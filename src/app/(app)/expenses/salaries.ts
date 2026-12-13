import { prisma } from "@/lib/prisma";
import { businessDateUTC, money } from "@/lib/format";
import { dayLabel } from "@/lib/season";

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
export async function salaryExpenseLines(): Promise<SalaryLine[]> {
  const paid = await prisma.weeklyPayroll.findMany({
    where: { status: "paid" },
    include: { employee: { select: { fullName: true } } },
  });
  return paid.map((p) => {
    const parts = [`Base ${money(p.baseAmount)}`, `commission ${money(p.commissionAmount)}`];
    if (p.bonusAmount > 0) parts.push(`extras ${money(p.bonusAmount)}`);
    if (p.bonusAmount < 0) parts.push(`deductions −${money(-p.bonusAmount)}`);
    if (p.deductions) parts.push(`accommodation −${money(p.deductions)}`);
    return {
      id: `salary-${p.id}`,
      title: `Salary · ${p.employee.fullName} · ${dayLabel(p.weekStartDate)} – ${dayLabel(p.weekEndDate)}`,
      amount: p.totalAmount,
      category: SALARY_CATEGORY,
      // Chosen when the week was marked paid; weeks marked before that choice existed were paid from the account
      paidBy: p.paymentMethod === "cash" ? "Cash" : "Account",
      datePaid: businessDateUTC(p.paidAt ?? p.updatedAt),
      notes: parts.join(" · "),
      auto: true,
      autoTip: SALARY_TIP,
    };
  });
}
