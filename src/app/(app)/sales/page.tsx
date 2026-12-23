import { prisma } from "@/lib/prisma";
import { PageHeader, PageBody } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { money, businessTodayUTC } from "@/lib/format";
import { addDaysUTC, dayLabel, overlapsSeason } from "@/lib/season";
import { selectedSeason } from "@/lib/season-server";
import { centerMetrics } from "@/lib/metrics";
import { Kpi } from "@/components/kpi";
import { SortableTable, type SortColumn, type SortRow } from "@/components/sortable-table";
import { EntryDetails } from "@/components/entry-details";
import { DollarSign, CalendarDays, Store, CreditCard } from "lucide-react";
import { SaleFormDialog } from "./sale-form-dialog";
import { RankedBarChart } from "@/components/ranked-bar-chart";
import { CentreDays } from "./centre-days";

export const dynamic = "force-dynamic";

// Fewer trading days than this and one big day would top the average.
const MIN_DAYS_FOR_AVG = 3;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const netOf = (r: { cashAmount: number; cardAmount: number; refundAmount: number }) =>
  r.cashAmount + r.cardAmount - r.refundAmount;

export default async function SalesPage() {
  const today = businessTodayUTC();
  const { season } = await selectedSeason();
  // The centre table covers the season picked, up to today; Today / Yesterday / This week stay live
  const from = season.from;
  const to = today;
  const rangeTo = season.to < today ? season.to : today;

  const prevDay = addDaysUTC(to, -1);
  const weekStart = addDaysUTC(to, -((to.getUTCDay() + 6) % 7));
  const last7From = addDaysUTC(to, -6);
  const prev7From = addDaysUTC(to, -13);
  // The page also needs the season (summary cards) and last week (vs same days)
  const thisMon = addDaysUTC(today, -((today.getUTCDay() + 6) % 7));
  const lastMon = addDaysUTC(thisMon, -7);
  const earliest = [from, prev7From, lastMon].reduce((a, b) => (a < b ? a : b));

  const [employees, centers, sales] = await Promise.all([
    prisma.employee.findMany({
      where: { status: "active" },
      orderBy: { fullName: "asc" },
    }),
    prisma.shoppingCenter.findMany({
      where: { bookings: { some: {} } },
      include: { bookings: { select: { from: true, to: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.dailySale.findMany({
      where: { date: { gte: earliest, lte: today } },
      select: {
        date: true,
        centerId: true,
        cashAmount: true,
        cardAmount: true,
        refundAmount: true,
        notes: true,
        center: { select: { name: true } },
        employeeSales: { select: { amount: true, employee: { select: { fullName: true } } } },
        saleExpenses: { select: { title: true, amount: true } },
      },
    }),
  ]);
  const withExpenses = sales.map((s) => ({ ...s, expenseTotal: s.saleExpenses.reduce((t, x) => t + x.amount, 0) }));

  // ---- Summary cards (centres booked in the season picked)
  const performance = centerMetrics(
    centers.filter((c) => c.bookings.some((b) => overlapsSeason(season, b.from, b.to))).map((c) => ({ id: c.id, name: c.name })),
    withExpenses,
    season.from,
    season.to,
    today
  );
  const seasonTotal = performance.reduce((t, c) => t + c.total, 0);
  // Cash vs credit this season (before refunds), same range as "Season to date"
  const seasonRows = sales.filter((s) => s.date >= season.from && s.date <= season.to && s.date <= today);
  const seasonCash = seasonRows.reduce((t, s) => t + s.cashAmount, 0);
  const seasonCard = seasonRows.reduce((t, s) => t + s.cardAmount, 0);
  const paidTotal = seasonCash + seasonCard;
  const pctOf = (n: number) => (paidTotal ? `${Math.round((n / paidTotal) * 100)}%` : "—");
  const seasonEntries = performance.reduce((t, c) => t + c.days, 0);
  const tradingCenters = performance.filter((c) => c.days > 0).length;
  // This week (Monday → today) vs the same weekdays last week
  const lastSameDay = addDaysUTC(today, -7);
  const weekSoFar = sales.filter((s) => s.date >= thisMon && s.date <= today).reduce((t, s) => t + netOf(s), 0);
  const lastWeekSoFar = sales.filter((s) => s.date >= lastMon && s.date <= lastSameDay).reduce((t, s) => t + netOf(s), 0);
  const weekChange = lastWeekSoFar ? (weekSoFar - lastWeekSoFar) / lastWeekSoFar : null;
  const bestAvgCenter = performance
    .filter((c) => c.days >= MIN_DAYS_FOR_AVG && c.avgPerDay !== null)
    .sort((a, b) => (b.avgPerDay ?? 0) - (a.avgPerDay ?? 0))[0];

  // ---- Range: every centre with a report in the range, booked now or not
  const inRange = withExpenses.filter((s) => s.date >= from && s.date <= rangeTo);
  const rangeCentres = [...new Map(inRange.map((s) => [s.centerId, s.center.name])).entries()].map(([id, name]) => ({ id, name }));
  const rangeStats = centerMetrics(rangeCentres, withExpenses, from, rangeTo, rangeTo);
  const sumNet = (rows: typeof sales) => rows.reduce((t, s) => t + netOf(s), 0);

  const dayKey = (d: Date) => d.getTime();
  const tips: Record<string, Record<string, React.ReactNode>> = {};
  const rows: SortRow[] = rangeStats.map((m) => {
    const own = sales.filter((s) => s.centerId === m.id);
    const onDay = (d: Date) => own.filter((s) => dayKey(s.date) === dayKey(d));
    const last7 = sumNet(own.filter((s) => s.date >= last7From && s.date <= to));
    const prev7 = sumNet(own.filter((s) => s.date >= prev7From && s.date < last7From));
    // Hover a day's amount for that report's details
    for (const [col, d] of [["today", to], ["yesterday", prevDay]] as const) {
      const r = onDay(d)[0];
      if (!r) continue;
      tips[m.id] = {
        ...tips[m.id],
        [col]: (
          <EntryDetails
            centre={m.name}
            date={iso(d)}
            e={{
              date: iso(d),
              centerId: m.id,
              cash: r.cashAmount,
              card: r.cardAmount,
              refund: r.refundAmount,
              notes: r.notes,
              sellers: r.employeeSales
                .map((es) => ({ name: es.employee.fullName, amount: es.amount }))
                .sort((a, b) => b.amount - a.amount),
              expenses: r.saleExpenses.map((x) => ({ title: x.title, amount: x.amount })),
            }}
          />
        ),
      };
    }
    // "—" means no report; a report with no sales shows $0
    return {
      id: m.id,
      name: m.name,
      today: onDay(to).length ? sumNet(onDay(to)) : null,
      yesterday: onDay(prevDay).length ? sumNet(onDay(prevDay)) : null,
      week: sumNet(own.filter((s) => s.date >= weekStart && s.date <= to)),
      last7,
      prev7,
      trend7: prev7 ? (last7 - prev7) / prev7 : null,
      trendTitle: prev7 ? `Last 7 days ${money(last7)} vs previous 7 days ${money(prev7)}` : null,
      days: m.days,
      avgPerDay: m.avgPerDay,
      total: m.total,
    };
  });
  const sumCol = (k: string) => rows.reduce((t, r) => t + ((r[k] as number | null) ?? 0), 0);
  const allLast7 = sumCol("last7");
  const allPrev7 = sumCol("prev7");
  const allDays = sumCol("days");
  const footer: SortRow = {
    id: "total",
    name: "Total",
    today: rows.some((r) => r.today !== null) ? sumCol("today") : null,
    yesterday: rows.some((r) => r.yesterday !== null) ? sumCol("yesterday") : null,
    week: sumCol("week"),
    last7: allLast7,
    trend7: allPrev7 ? (allLast7 - allPrev7) / allPrev7 : null,
    trendTitle: allPrev7 ? `Last 7 days ${money(allLast7)} vs previous 7 days ${money(allPrev7)}` : null,
    avgPerDay: allDays ? sumCol("total") / allDays : null,
    total: sumCol("total"),
  };
  const columns: SortColumn[] = [
    { key: "name", label: "Centre", kind: "text" },
    { key: "today", label: "Today", kind: "money" },
    { key: "yesterday", label: "Yesterday", kind: "money" },
    { key: "week", label: "This week", kind: "money" },
    { key: "last7", label: "Last 7 days", kind: "money", strong: true },
    {
      key: "trend7",
      label: "Trend",
      kind: "trend",
      tooltip: "Last 7 days compared with the 7 days before. Hover a value for the amounts.",
      cellTitle: "trendTitle",
    },
    { key: "avgPerDay", label: "Avg / day", kind: "money", tooltip: "Season total ÷ days with a report" },
    { key: "total", label: "Total", kind: "money", strong: true },
  ];
  const rangeLabel = `${dayLabel(from)} – ${dayLabel(rangeTo)}`;

  // Day by day: every report this season, for any centre that reported (booked now or not)
  const seasonReports = sales.filter((s) => s.date >= season.from && s.date <= season.to);
  const dayCentres = [...new Map(seasonReports.map((s) => [s.centerId, s.center.name])).entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const dayEntries = seasonReports.map((s) => ({
    date: iso(s.date),
    centerId: s.centerId,
    cash: s.cashAmount,
    card: s.cardAmount,
    refund: s.refundAmount,
    notes: s.notes,
    sellers: s.employeeSales
      .map((es) => ({ name: es.employee.fullName, amount: es.amount }))
      .sort((a, b) => b.amount - a.amount),
    expenses: s.saleExpenses.map((x) => ({ title: x.title, amount: x.amount })),
  }));

  return (
    <>
      <PageHeader
        title="Sales"
        description="By centre, for any date range"
        action={
          <SaleFormDialog
            centers={centers.map((c) => ({ id: c.id, name: c.name }))}
            employees={employees.map((e) => ({
              id: e.id,
              fullName: e.fullName,
            }))}
          />
        }
      />
      <PageBody>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <Kpi
            label="Season to date"
            value={money(seasonTotal)}
            sub={`${seasonEntries} report${seasonEntries === 1 ? "" : "s"} · ${tradingCenters} center${tradingCenters === 1 ? "" : "s"} trading`}
            tone="emerald"
            icon={DollarSign}
          />
          <Kpi
            label="This week so far"
            value={money(weekSoFar)}
            change={{ value: weekChange, vs: "same days last week" }}
            sub={`Last week same days ${money(lastWeekSoFar)}`}
            tone="sky"
            icon={CalendarDays}
          />
          <Kpi
            label="Best average / day"
            compact
            value={bestAvgCenter ? `${bestAvgCenter.name} · ${money(bestAvgCenter.avgPerDay ?? 0)}` : "—"}
            sub={bestAvgCenter ? `Over ${bestAvgCenter.days} trading days` : `Needs ${MIN_DAYS_FOR_AVG}+ trading days`}
            tone="amber"
            icon={Store}
          />
          <Kpi
            label="Cash vs credit (season)"
            compact
            value={
              paidTotal
                ? `Credit · ${money(seasonCard)} (${pctOf(seasonCard)})\nCash · ${money(seasonCash)} (${pctOf(seasonCash)})`
                : "—"
            }
            sub={paidTotal ? "Season to date, before refunds" : "No sales yet"}
            tone="violet"
            icon={CreditCard}
          />
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="min-w-0 flex flex-col">
            <CardHeader>
              <CardTitle>Sales by centre (season)</CardTitle>
              <p className="text-xs text-zinc-500">Net sales (cash + card − refunds) in {season.label}, since {dayLabel(season.from)}.</p>
            </CardHeader>
            <CardContent className="mt-auto">
              <RankedBarChart
                kind="money"
                vertical
                color="blue"
                label="Season to date"
                data={performance.map((c) => ({ name: c.name, value: c.total }))}
              />
            </CardContent>
          </Card>
          <Card className="min-w-0 flex flex-col">
            <CardHeader>
              <CardTitle>Average sales per day by centre (season)</CardTitle>
              <p className="text-xs text-zinc-500">Net sales ÷ days with a report, so centres that opened later compare fairly.</p>
            </CardHeader>
            <CardContent className="mt-auto">
              <RankedBarChart
                kind="money"
                vertical
                color="orange"
                label="Average per day"
                data={performance.map((c) => ({ name: c.name, value: c.avgPerDay ?? 0 }))}
              />
            </CardContent>
          </Card>
        </div>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle>
              Sales by centre <span className="font-normal text-zinc-500">· {season.label}, {rangeLabel}</span>
            </CardTitle>
            <p className="text-xs text-zinc-500">
              Avg / day and Total cover the season so far. Hover a day&apos;s amount for its report. Click a column header to sort.
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <SortableTable
              columns={columns}
              rows={rows}
              footer={footer}
              cellTips={tips}
              defaultSort={{ key: "total", dir: "desc" }}
              empty="No sales in this date range."
            />
          </CardContent>
        </Card>
        <CentreDays centres={dayCentres} entries={dayEntries} />
      </PageBody>
    </>
  );
}
