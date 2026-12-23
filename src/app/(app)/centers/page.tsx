import { prisma } from "@/lib/prisma";
import { PageHeader, PageBody } from "@/components/page-header";
import { selectedSeason } from "@/lib/season-server";
import { overlapsSeason, seasonForDate } from "@/lib/season";
import { bookingLabel } from "@/lib/bookings";
import { NewCenterButton } from "./center-dialog";
import { KanbanBoard, type BoardCard } from "./kanban-board";

export const dynamic = "force-dynamic";

export default async function CentersPage() {
  const { season } = await selectedSeason();
  const centers = await prisma.shoppingCenter.findMany({
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    include: {
      bookings: { include: { payments: { select: { amount: true } } }, orderBy: { from: "desc" } },
      sales: { select: { date: true, cashAmount: true, cardAmount: true, refundAmount: true } },
    },
  });

  const cards: BoardCard[] = centers.map((c) => {
    const now = c.bookings.filter((b) => overlapsSeason(season, b.from, b.to));
    // Column: booked in the season picked, else the pipeline status. "booked" without a booking in this
    // season = Previous bookings (needs a booking in another season).
    const column = now.length
      ? "booked"
      : c.status === "contacted" || c.status === "need_to_contact"
        ? c.status
        : c.bookings.length
          ? "previous"
          : "need_to_contact";
    // Last season with a booking, other than this one: when, how many bookings, sales during them
    const other = c.bookings.filter((b) => !now.includes(b));
    const lastSeason = other.length ? seasonForDate(other[0].from) : null;
    const lastBookings = lastSeason ? other.filter((b) => seasonForDate(b.from).key === lastSeason.key) : [];
    const lastSales = c.sales
      .filter((s) => lastBookings.some((b) => s.date >= b.from && s.date <= b.to))
      .reduce((t, s) => t + s.cashAmount + s.cardAmount - s.refundAmount, 0);
    return {
      id: c.id,
      name: c.name,
      region: c.region,
      contactName: c.contactName,
      notes: c.notes,
      status: c.status,
      column,
      seasonDates: now.length ? [...now].reverse().map(bookingLabel).join(" · ") : null,
      previous: lastSeason
        ? {
            season: lastSeason.label,
            count: lastBookings.length,
            dates: [...lastBookings].reverse().map(bookingLabel).join(" · "),
            sales: lastSales,
          }
        : null,
      bookings: c.bookings.map((b) => ({
        id: b.id,
        from: b.from.toISOString().slice(0, 10),
        to: b.to.toISOString().slice(0, 10),
        total: b.total,
        paid: b.payments.reduce((t, p) => t + p.amount, 0),
        payments: b.payments.length,
      })),
    };
  });

  return (
    <>
      <PageHeader
        title="Bookings"
        description={`Leasing pipeline for ${season.label}. Drag cards between columns, or tap a card to edit it and its bookings.`}
        action={<NewCenterButton />}
      />
      <PageBody>
        <KanbanBoard initial={cards} seasonLabel={season.label} />
      </PageBody>
    </>
  );
}
