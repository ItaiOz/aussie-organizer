"use server";
import { revalidatePath } from "next/cache";
import { auth } from "../../../../auth";
import { prisma } from "@/lib/prisma";
import { dateOnlyUTC } from "@/lib/format";
import { addDaysUTC } from "@/lib/season";
import { COMMISSION_OPTIONS, DAILY_BASE_OPTIONS, weeklyPay, weeklyWork } from "@/lib/metrics";

async function canManagePayroll() {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  return !!session?.user && role !== "staff";
}

// Save a person's rates. null clears it (pay then shows "—").
export async function updateRates(employeeId: string, dailyBase: number | null, commissionPct: number | null) {
  if (!(await canManagePayroll())) return { ok: false, error: "Not allowed" } as const;
  if (dailyBase !== null && !(DAILY_BASE_OPTIONS as readonly number[]).includes(dailyBase))
    return { ok: false, error: "Pick a daily base of 100, 150 or 200" } as const;
  if (commissionPct !== null && !(COMMISSION_OPTIONS as readonly number[]).includes(commissionPct))
    return { ok: false, error: "Pick a commission between 10% and 30%" } as const;
  await prisma.employee.update({ where: { id: employeeId }, data: { dailyBase, commissionPct } });
  revalidatePath("/payroll");
  return { ok: true } as const;
}

// Mark a week paid (stores the amounts at that moment) or unpaid (removes the record).
export async function setPaid(employeeId: string, weekStart: string, paid: boolean) {
  if (!(await canManagePayroll())) return { ok: false, error: "Not allowed" } as const;
  const start = dateOnlyUTC(weekStart);
  if (isNaN(start.getTime()) || start.getUTCDay() !== 1) return { ok: false, error: "Not a valid week" } as const;
  const end = addDaysUTC(start, 6);

  if (!paid) {
    await prisma.weeklyPayroll.deleteMany({ where: { employeeId, weekStartDate: start } });
    revalidatePath("/payroll");
    return { ok: true } as const;
  }

  // Recalculate from the database rather than trusting the page
  const [employee, sales] = await Promise.all([
    prisma.employee.findUnique({ where: { id: employeeId }, select: { dailyBase: true, commissionPct: true } }),
    prisma.employeeSale.findMany({
      where: { employeeId, dailySale: { date: { gte: start, lte: end } } },
      select: { amount: true, dailySale: { select: { date: true } } },
    }),
  ]);
  if (!employee) return { ok: false, error: "Employee not found" } as const;
  const work = weeklyWork(sales.map((s) => ({ employeeId, date: s.dailySale.date, amount: s.amount })), [start])[employeeId]?.[weekStart];
  const pay = weeklyPay(work, employee.dailyBase, employee.commissionPct);
  if (pay === null || !work) return { ok: false, error: "Set the rates first, and there must be days worked that week" } as const;

  const amounts = {
    weekEndDate: end,
    baseAmount: (employee.dailyBase ?? 0) * work.days,
    salesTotal: work.sales,
    commissionAmount: ((employee.commissionPct ?? 0) / 100) * work.sales,
    totalAmount: pay,
    status: "paid",
    paidAt: new Date(),
  };
  await prisma.weeklyPayroll.upsert({
    where: { employeeId_weekStartDate: { employeeId, weekStartDate: start } },
    create: { employeeId, weekStartDate: start, ...amounts },
    update: amounts,
  });
  revalidatePath("/payroll");
  return { ok: true } as const;
}
