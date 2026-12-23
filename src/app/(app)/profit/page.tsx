import { prisma } from "@/lib/prisma";
import { PageHeader, PageBody } from "@/components/page-header";
import { businessTodayUTC } from "@/lib/format";
import { addDaysUTC, dayLabel, expensesFrom } from "@/lib/season";
import { selectedSeason } from "@/lib/season-server";
import { bookedDaysLeft, bookingLabel, type Span } from "@/lib/bookings";
import { EMPTY_PLAN } from "@/lib/profit";
import { BOOKINGS_CATEGORY } from "../expenses/categories";
import { ProfitCalculator, type CentreRow } from "./profit-calculator";

export const dynamic = "force-dynamic";

// Last day the paid weeks reach without a gap, from the first booked day; null when nothing says
// which days were paid (payments for the whole booking).
function paidTo(bookings: Span[], covered: Span[]) {
  if (!bookings.length || !covered.length) return null;
  let reach = addDaysUTC(bookings.reduce((a, b) => (b.from < a ? b.from : a), bookings[0].from), -1);
  for (const c of [...covered].sort((a, b) => a.from.getTime() - b.from.getTime())) {
    if (c.from > addDaysUTC(reach, 1)) break;
    if (c.to > reach) reach = c.to;
  }
  return reach >= bookings[0].from ? reach : null;
}

export default async function ProfitPage() {
  const today = businessTodayUTC();
  const { season } = await selectedSeason();

  const [centres, sales, unmatchedPayments, plans] = await Promise.all([
    // Centres booked in the season, or with sales in it
    prisma.shoppingCenter.findMany({
      where: {
        OR: [
          { bookings: { some: { from: { lte: season.to }, to: { gte: season.from } } } },
          { sales: { some: { date: { gte: season.from, lte: season.to } } } },
        ],
      },
      include: {
        bookings: {
          where: { from: { lte: season.to }, to: { gte: season.from } },
          include: { payments: { select: { amount: true, coversFrom: true, coversTo: true } } },
          orderBy: { from: "asc" },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.dailySale.groupBy({
      by: ["centerId"],
      where: { date: { gte: season.from, lte: season.to } },
      _sum: { cashAmount: true, cardAmount: true, refundAmount: true },
      _count: { _all: true },
      _max: { date: true },
    }),
    // Booking payments not attached to a booking yet
    prisma.expense.findMany({
      where: { category: BOOKINGS_CATEGORY, bookingId: null, datePaid: { gte: expensesFrom(season), lte: season.to } },
      orderBy: { datePaid: "asc" },
    }),
    prisma.profitPlan.findMany({ where: { season: season.key } }),
  ]);

  const salesBy = new Map(sales.map((s) => [s.centerId, s]));
  const planBy = new Map(plans.map((p) => [p.centerId, p]));
  const unmatched = unmatchedPayments.map((b) => ({ date: dayLabel(b.datePaid), title: b.title, amount: b.amount }));

  const rows: CentreRow[] = centres.map((c) => {
    const s = salesBy.get(c.id);
    const salesSoFar = s ? (s._sum.cashAmount ?? 0) + (s._sum.cardAmount ?? 0) - (s._sum.refundAmount ?? 0) : 0;
    const reports = s?._count._all ?? 0;
    // Suggested projection: average per report day × booked days left in the season (after the last
    // report, or from today), without Christmas Day
    const after = s?._max.date ?? addDaysUTC(today, -1);
    const daysLeft = bookedDaysLeft(c.bookings, season, after);
    const avgPerDay = reports ? salesSoFar / reports : 0;
    const p = planBy.get(c.id);
    const payments = c.bookings.flatMap((b) => b.payments);
    // Fully paid needs every booking's total; one missing means "not fully paid"
    const bookingTotal = c.bookings.length && c.bookings.every((b) => b.total !== null) ? c.bookings.reduce((a, b) => a + (b.total ?? 0), 0) : null;
    const covered = payments.flatMap((x) => (x.coversFrom && x.coversTo ? [{ from: x.coversFrom, to: x.coversTo }] : []));
    const reach = paidTo(c.bookings, covered);
    return {
      id: c.id,
      name: c.name,
      salesSoFar,
      reports,
      bookedDates: c.bookings.length ? c.bookings.map(bookingLabel).join(" · ") : null,
      centreCost: payments.reduce((a, x) => a + x.amount, 0),
      avgPerDay,
      daysLeft,
      plan: p ? { projectedSales: p.projectedSales, accommodation: p.accommodation, car: p.car, petrol: p.petrol, other: p.other } : EMPTY_PLAN,
      bookingTotal,
      paidTo: reach ? dayLabel(reach) : null,
      savedAt: p?.updatedAt.toISOString() ?? null,
    };
  });

  return (
    <>
      <PageHeader
        title="Profit calculator"
        description={`${season.label}: sales so far + your expected sales to the end of each booking, less the centre booking, stock (20%), staff (20%), GST and your own costs.`}
      />
      <PageBody>
        <ProfitCalculator rows={rows} unmatched={unmatched} season={season.key} seasonLabel={season.label} />
      </PageBody>
    </>
  );
}
