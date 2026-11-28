import { prisma } from "@/lib/prisma";
import { PageHeader, PageBody } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { businessTodayUTC } from "@/lib/format";
import { addDaysUTC, dayLabel, seasonEnd, seasonStart } from "@/lib/season";
import { weeklyWork } from "@/lib/metrics";
import { PayrollTable, type PayrollPerson, type PayrollWeek } from "./payroll-table";

export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  const today = businessTodayUTC();
  // Season weeks, Monday to Sunday, oldest first
  const weekStarts: Date[] = [];
  for (let mon = seasonStart(); mon <= seasonEnd(); mon = addDaysUTC(mon, 7)) weekStarts.push(mon);
  const weeks: PayrollWeek[] = weekStarts.map((mon) => {
    const sun = addDaysUTC(mon, 6);
    return {
      key: mon.toISOString().slice(0, 10),
      label: `${dayLabel(mon)} – ${dayLabel(sun)}`,
      future: mon > today,
      current: mon <= today && today <= sun,
    };
  });

  const [employees, sales, paid] = await Promise.all([
    prisma.employee.findMany({ orderBy: { fullName: "asc" } }),
    prisma.employeeSale.findMany({
      where: { dailySale: { date: { gte: seasonStart(), lte: seasonEnd() } } },
      select: { employeeId: true, amount: true, dailySale: { select: { date: true } } },
    }),
    prisma.weeklyPayroll.findMany({
      where: { status: "paid" },
      select: { employeeId: true, weekStartDate: true, totalAmount: true, paidAt: true },
    }),
  ]);

  const work = weeklyWork(
    sales.map((s) => ({ employeeId: s.employeeId, date: s.dailySale.date, amount: s.amount })),
    weekStarts
  );
  const paidBy: Record<string, PayrollPerson["paid"]> = {};
  for (const p of paid)
    (paidBy[p.employeeId] ??= {})[p.weekStartDate.toISOString().slice(0, 10)] = {
      amount: p.totalAmount,
      paidAt: (p.paidAt ?? p.weekStartDate).toISOString(),
    };

  const people: PayrollPerson[] = employees.map((e) => ({
    id: e.id,
    name: e.fullName,
    dailyBase: e.dailyBase,
    commissionPct: e.commissionPct,
    work: work[e.id] ?? {},
    paid: paidBy[e.id] ?? {},
  }));

  return (
    <>
      <PageHeader
        title="Weekly payroll"
        description="Pay = daily base × days worked + commission % × own sales, per Monday–Sunday week"
      />
      <PageBody>
        <Card>
          <CardContent className="p-0">
            <PayrollTable weeks={weeks} people={people} />
          </CardContent>
        </Card>
        <p className="mt-3 text-xs text-zinc-500">
          Days worked are days on a daily report ($0 days included). Changing a rate saves straight away. Click the circle
          next to a week&apos;s pay to mark it paid.
        </p>
      </PageBody>
    </>
  );
}
