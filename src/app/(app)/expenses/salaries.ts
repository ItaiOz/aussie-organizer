import { prisma } from "@/lib/prisma";
import { businessDateUTC, money } from "@/lib/format";
import { dayLabel } from "@/lib/season";
import { isFuel } from "@/lib/metrics";

export const SALARY_CATEGORY = "Salaries";
export const SALARY_TIP =
  "Added when this week is marked paid on Weekly payroll. To remove it, unmark the week there.";

export type SalaryLine = {
  id: string;
  title: string;
  amount: number;
  category: string;
  paidBy: string;
  datePaid: Date;
  notes: string;
  auto: true;
  autoTip: string;
};

// One read-only Salaries line per week marked paid on Weekly payroll, dated the day it was marked
// (Brisbane). Unmarking deletes the payroll record, so the line disappears with it.
// Fuel someone paid themselves and got back as a payroll extra counts as Petrol, not salary:
// each such extra in a paid week becomes its own Petrol line and comes off that week's salary line.
export async function salaryExpenseLines(): Promise<SalaryLine[]> {
  const paid = await prisma.weeklyPayroll.findMany({
    where: { status: "paid" },
    include: { employee: { select: { fullName: true } } },
  });
  const extras = await prisma.payrollExtra.findMany({
    where: { amount: { gt: 0 }, employeeId: { in: paid.map((p) => p.employeeId) } },
  });
  return paid.flatMap((p) => {
    const datePaid = businessDateUTC(p.paidAt ?? p.updatedAt);
    const paidBy = p.paymentMethod === "cash" ? "Cash" : "Account";
    const fuel = extras.filter(
      (x) => x.employeeId === p.employeeId && x.weekStart.getTime() === p.weekStartDate.getTime() && isFuel(x.reason)
    );
    const fuelTotal = fuel.reduce((t, x) => t + x.amount, 0);
    const parts = [`Base ${money(p.baseAmount)}`, `commission ${money(p.commissionAmount)}`];
    if (p.bonusAmount > 0) parts.push(`extras ${money(p.bonusAmount)}`);
    if (p.bonusAmount < 0) parts.push(`deductions −${money(-p.bonusAmount)}`);
    if (p.deductions) parts.push(`accommodation −${money(p.deductions)}`);
    if (fuelTotal) parts.push(`fuel paid back ${money(fuelTotal)} listed under Petrol`);
    const salary: SalaryLine = {
      id: `salary-${p.id}`,
      title: `Salary · ${p.employee.fullName} · ${dayLabel(p.weekStartDate)} – ${dayLabel(p.weekEndDate)}`,
      amount: p.totalAmount - fuelTotal,
      category: SALARY_CATEGORY,
      paidBy,
      datePaid,
      notes: parts.join(" · "),
      auto: true,
      autoTip: SALARY_TIP,
    };
    const fuelLines: SalaryLine[] = fuel.map((x) => ({
      id: `salary-fuel-${x.id}`,
      title: `${p.employee.fullName} – ${x.reason} (paid back in salary)`,
      amount: x.amount,
      category: "Petrol",
      paidBy,
      datePaid,
      notes: `Part of ${p.employee.fullName}'s pay for ${dayLabel(p.weekStartDate)} – ${dayLabel(p.weekEndDate)}`,
      auto: true,
      autoTip: "Fuel paid back as a payroll extra. Added when the week is marked paid on Weekly payroll; edit the extra there.",
    }));
    return [salary, ...fuelLines];
  });
}
