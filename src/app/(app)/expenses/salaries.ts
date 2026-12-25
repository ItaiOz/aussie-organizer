import { prisma } from "@/lib/prisma";
import { businessDateUTC, money, moneyCents } from "@/lib/format";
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
// (Brisbane); a week paid part in cash, part from the account ("split") gets one line for each part.
// Unmarking deletes the payroll record, so the line disappears with it.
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
    const week = `${dayLabel(p.weekStartDate)} – ${dayLabel(p.weekEndDate)}`;
    // How much of the week was paid in cash and how much from the account (a split week has both)
    const split = p.paymentMethod === "split";
    const cashPart = split ? p.cashAmount : p.paymentMethod === "cash" ? p.totalAmount : 0;
    const left = { Cash: cashPart, Account: p.totalAmount - cashPart };
    const fuel = extras.filter(
      (x) => x.employeeId === p.employeeId && x.weekStart.getTime() === p.weekStartDate.getTime() && isFuel(x.reason)
    );
    // Each fuel line comes out of the account part first, then the cash part
    const fuelLines: SalaryLine[] = fuel.map((x) => {
      const by: "Cash" | "Account" =
        left.Account >= x.amount - 0.005 ? "Account" : left.Cash >= x.amount - 0.005 ? "Cash" : left.Account >= left.Cash ? "Account" : "Cash";
      left[by] -= x.amount;
      return {
        id: `salary-fuel-${x.id}`,
        title: `${p.employee.fullName} – ${x.reason} (paid back in salary)`,
        amount: x.amount,
        category: "Petrol",
        paidBy: by,
        datePaid,
        notes: `Part of ${p.employee.fullName}'s pay for ${week}`,
        auto: true,
        autoTip: "Fuel paid back as a payroll extra. Added when the week is marked paid on Weekly payroll; edit the extra there.",
      };
    });
    const fuelTotal = fuel.reduce((t, x) => t + x.amount, 0);
    const parts = [`Base ${money(p.baseAmount)}`, `commission ${money(p.commissionAmount)}`];
    if (p.bonusAmount > 0) parts.push(`extras ${money(p.bonusAmount)}`);
    if (p.bonusAmount < 0) parts.push(`deductions −${money(-p.bonusAmount)}`);
    if (p.deductions) parts.push(`accommodation −${money(p.deductions)}`);
    if (fuelTotal) parts.push(`fuel paid back ${money(fuelTotal)} listed under Petrol`);
    if (split) parts.push(`paid ${moneyCents(p.cashAmount)} in cash + ${moneyCents(p.totalAmount - p.cashAmount)} from the account`);
    const line = (by: "Cash" | "Account", suffix: string): SalaryLine => ({
      id: `salary-${p.id}${suffix}`,
      title: `Salary · ${p.employee.fullName} · ${week}${split ? ` (${by === "Cash" ? "cash" : "account"} part)` : ""}`,
      amount: left[by],
      category: SALARY_CATEGORY,
      paidBy: by,
      datePaid,
      notes: parts.join(" · "),
      auto: true,
      autoTip: SALARY_TIP,
    });
    const salaries = split
      ? [line("Cash", "-cash"), line("Account", "-account")].filter((l) => l.amount > 0.005)
      : [line(p.paymentMethod === "cash" ? "Cash" : "Account", "")];
    return [...salaries, ...fuelLines];
  });
}
