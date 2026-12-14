import { prisma } from "@/lib/prisma";
import { PageHeader, PageBody } from "@/components/page-header";
import { businessTodayUTC, dateOnlyUTC } from "@/lib/format";
import { DAY_MS, SEASON_TO, dayLabel } from "@/lib/season";
import { EMPTY_PLAN, centreForBooking } from "@/lib/profit";
import { ProfitCalculator, type CentreRow } from "./profit-calculator";

export const dynamic = "force-dynamic";

const BOOKINGS_CATEGORY = "Centre bookings";

export default async function ProfitPage() {
  const today = businessTodayUTC();
  // Last trading day before Christmas
  const christmasEve = dateOnlyUTC(`${SEASON_TO.slice(0, 4)}-12-24`);

  const [centres, sales, bookings, plans] = await Promise.all([
    prisma.shoppingCenter.findMany({ where: { OR: [{ status: "booked" }, { sales: { some: {} } }] }, orderBy: { name: "asc" } }),
    prisma.dailySale.groupBy({
      by: ["centerId"],
      _sum: { cashAmount: true, cardAmount: true, refundAmount: true },
      _count: { _all: true },
      _max: { date: true },
    }),
    prisma.expense.findMany({ where: { category: BOOKINGS_CATEGORY }, orderBy: { datePaid: "asc" } }),
    prisma.profitPlan.findMany(),
  ]);

  const salesBy = new Map(sales.map((s) => [s.centerId, s]));
  const planBy = new Map(plans.map((p) => [p.centerId, p]));
  const bookingsBy = new Map<string, { date: string; title: string; amount: number }[]>();
  const unmatched: { date: string; title: string; amount: number }[] = [];
  for (const b of bookings) {
    const line = { date: dayLabel(b.datePaid), title: b.title, amount: b.amount };
    const c = centreForBooking(b.title, centres);
    if (c) bookingsBy.set(c.id, [...(bookingsBy.get(c.id) ?? []), line]);
    else unmatched.push(line);
  }

  const rows: CentreRow[] = centres.map((c) => {
    const s = salesBy.get(c.id);
    const salesSoFar = s ? (s._sum.cashAmount ?? 0) + (s._sum.cardAmount ?? 0) - (s._sum.refundAmount ?? 0) : 0;
    const reports = s?._count._all ?? 0;
    // Suggested projection: average per report day × days left (after the last report, to Christmas Eve or the booking's end)
    const end = c.bookedTo && c.bookedTo < christmasEve ? c.bookedTo : christmasEve;
    const from = s?._max.date ? new Date(s._max.date.getTime() + DAY_MS) : today;
    const daysLeft = Math.max(0, Math.round((end.getTime() - from.getTime()) / DAY_MS) + 1);
    const avgPerDay = reports ? salesSoFar / reports : 0;
    const p = planBy.get(c.id);
    const lines = bookingsBy.get(c.id) ?? [];
    return {
      id: c.id,
      name: c.name,
      salesSoFar,
      reports,
      bookedDates: c.bookedFrom && c.bookedTo ? `${dayLabel(c.bookedFrom)} – ${dayLabel(c.bookedTo)}` : null,
      centreCost: lines.reduce((a, l) => a + l.amount, 0),
      avgPerDay,
      daysLeft,
      plan: p ? { projectedSales: p.projectedSales, accommodation: p.accommodation, car: p.car, petrol: p.petrol, other: p.other } : EMPTY_PLAN,
      bookingTotal: p?.bookingTotal ?? null,
      savedAt: p?.updatedAt.toISOString() ?? null,
    };
  });

  return (
    <>
      <PageHeader
        title="Profit calculator"
        description="Sales so far + your expected sales to Christmas, less the centre booking, stock (20%), staff (20%), GST and your own costs."
      />
      <PageBody>
        <ProfitCalculator rows={rows} unmatched={unmatched} />
      </PageBody>
    </>
  );
}
