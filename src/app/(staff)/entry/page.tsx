import { prisma } from "@/lib/prisma";
import { EntryScreen } from "./entry-screen";
import { getOwnedIds } from "./session-entries";
import { businessTodayUTC } from "@/lib/format";
import { addDaysUTC } from "@/lib/season";

export const dynamic = "force-dynamic";

export default async function EntryPage() {
  const ownedIds = await getOwnedIds();
  // A day ahead of Brisbane, so NSW phones (an hour ahead) see centres on their first day
  const today = addDaysUTC(businessTodayUTC(), 1);
  const [centers, employees, mine] = await Promise.all([
    // Centres booked in the last two weeks (or today), so late reports can still be entered
    prisma.shoppingCenter.findMany({
      where: { bookings: { some: { from: { lte: today }, to: { gte: addDaysUTC(today, -14) } } } },
      orderBy: { name: "asc" },
    }),
    prisma.employee.findMany({ where: { status: "active" }, orderBy: { fullName: "asc" } }),
    ownedIds.length
      ? prisma.dailySale.findMany({
          where: { id: { in: ownedIds } },
          include: { center: true, employeeSales: true, saleExpenses: true },
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        })
      : Promise.resolve([]),
  ]);

  return (
    <EntryScreen
      centers={centers.map((c) => ({ id: c.id, name: c.name }))}
      employees={employees.map((e) => ({ id: e.id, fullName: e.fullName }))}
      submissions={mine.map((s) => ({
        id: s.id,
        centerId: s.centerId,
        centerName: s.center.name,
        date: s.date.toISOString().slice(0, 10),
        createdAt: s.createdAt.toISOString(),
        cashAmount: s.cashAmount,
        cardAmount: s.cardAmount,
        refundAmount: s.refundAmount,
        notes: s.notes,
        employeeSales: s.employeeSales.map((es) => ({ employeeId: es.employeeId, amount: es.amount })),
        expenses: s.saleExpenses.map((ex) => ({ title: ex.title, amount: ex.amount })),
      }))}
    />
  );
}
