import { prisma } from "@/lib/prisma";
import { PageHeader, PageBody } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { businessTodayUTC } from "@/lib/format";
import { addDaysUTC, dayLabel } from "@/lib/season";
import { selectedSeason } from "@/lib/season-server";
import { weeklyWork } from "@/lib/metrics";
import { PayrollTable, type PayrollPerson, type PayrollWeek } from "./payroll-table";

export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  const today = businessTodayUTC();
  const { season } = await selectedSeason();
  // The season's weeks, Monday to Sunday, oldest first
  const weekStarts: Date[] = [];
  for (let mon = season.from; mon <= season.to; mon = addDaysUTC(mon, 7)) weekStarts.push(mon);
  const allWeeks: PayrollWeek[] = weekStarts.map((mon) => {
    const sun = addDaysUTC(mon, 6);
    return {
      key: mon.toISOString().slice(0, 10),
      label: `${dayLabel(mon)} – ${dayLabel(sun)}`,
      future: mon > today,
      current: mon <= today && today <= sun,
    };
  });

  const [employees, sales, paid, extras] = await Promise.all([
    prisma.employee.findMany({ orderBy: { fullName: "asc" } }),
    prisma.employeeSale.findMany({
      where: { dailySale: { date: { gte: season.from, lte: season.to } } },
      select: { employeeId: true, amount: true, dailySale: { select: { date: true } } },
    }),
    prisma.weeklyPayroll.findMany({
      where: { status: "paid" },
      select: { employeeId: true, weekStartDate: true, totalAmount: true, paidAt: true, paymentMethod: true, cashAmount: true },
    }),
    prisma.payrollExtra.findMany({
      where: { weekStart: { gte: season.from, lte: season.to } },
      orderBy: { createdAt: "asc" },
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
      method: p.paymentMethod === "cash" ? "cash" : p.paymentMethod === "split" ? "split" : "account",
      cash: p.paymentMethod === "split" ? p.cashAmount : p.paymentMethod === "cash" ? p.totalAmount : 0,
    };

  const extrasBy: Record<string, PayrollPerson["extras"]> = {};
  for (const x of extras)
    ((extrasBy[x.employeeId] ??= {})[x.weekStart.toISOString().slice(0, 10)] ??= []).push({
      id: x.id,
      amount: x.amount,
      reason: x.reason,
    });

  // Leave out the season's first weeks while nobody worked yet (Q4 2026 starts in late September)
  const hasData = (key: string) =>
    Object.values(work).some((w) => w[key]) || Object.values(extrasBy).some((x) => x?.[key]) || paid.some((p) => p.weekStartDate.toISOString().slice(0, 10) === key);
  const firstUsed = allWeeks.findIndex((w) => hasData(w.key) || w.current);
  const weeks = firstUsed > 0 ? allWeeks.slice(firstUsed) : allWeeks;

  const people: PayrollPerson[] = employees.map((e) => ({
    id: e.id,
    name: e.fullName,
    dailyBase: e.dailyBase,
    commissionPct: e.commissionPct,
    accommodation: e.accommodation,
    work: work[e.id] ?? {},
    paid: paidBy[e.id] ?? {},
    extras: extrasBy[e.id] ?? {},
  }));

  return (
    <>
      <PageHeader
        title="Weekly payroll"
        description="Each day worked pays commission % × that day's own sales, or the daily base if that's higher. Week = the days + extra payments − deductions − accommodation, Monday–Sunday."
      />
      <PageBody>
        <Card>
          <CardContent className="p-0">
            <PayrollTable weeks={weeks} people={people} exportFrom={(weeks[0]?.key ?? season.from.toISOString()).slice(0, 10)} exportTo={(today < season.to ? today : season.to).toISOString().slice(0, 10)} />
          </CardContent>
        </Card>
        <p className="mt-3 text-xs text-zinc-500">
          Days worked are days on a daily report ($0 days included). Each day pays commission on that day&apos;s own
          sales, or the daily base if the commission would be lower (never both). Tap a Total
          for the breakdown.
          Tap + in a week&apos;s Extras column to add a bonus or other extra payment, or a deduction (with a reason); tap the
          amount to see or remove them. A week&apos;s pay can go below $0 (shown in red); it can&apos;t be marked paid until it&apos;s above $0. Accommodation is a weekly amount for 6 nights: a week takes off (days worked + 1)/6 of it, the full amount from 5 days, nothing with no days. Click the pencil to change a person&apos;s rates, then the tick to save. Click the
          circle next to a week&apos;s pay to mark it paid: it&apos;s added to Expenses under Salaries, and removed
          again if you unmark it.
        </p>
      </PageBody>
    </>
  );
}
