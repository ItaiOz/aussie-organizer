"use server";
import { revalidatePath } from "next/cache";
import { auth } from "../../../../auth";
import { prisma } from "@/lib/prisma";
import { dateOnlyUTC, moneyCents } from "@/lib/format";
import { addDaysUTC } from "@/lib/season";
import {
  ACCOMMODATION_MAX,
  accommodationFor,
  ACCOMMODATION_MIN,
  COMMISSION_OPTIONS,
  DAILY_BASE_OPTIONS,
  weeklyPay,
  weeklyPayParts,
  weeklyWork,
} from "@/lib/metrics";

// Paid weeks show up as Salaries lines on Expenses and in the Dashboard break-even chart
function refreshPaidViews() {
  revalidatePath("/payroll");
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}

async function canManagePayroll() {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  return !!session?.user && role !== "staff";
}

// Save a person's rates. null clears it (pay then shows "—"; no accommodation means nothing deducted).
export async function updateRates(
  employeeId: string,
  dailyBase: number | null,
  commissionPct: number | null,
  accommodation: number | null
) {
  if (!(await canManagePayroll())) return { ok: false, error: "Not allowed" } as const;
  if (dailyBase !== null && !(DAILY_BASE_OPTIONS as readonly number[]).includes(dailyBase))
    return { ok: false, error: "Pick a daily base of 100, 150 or 200" } as const;
  if (commissionPct !== null && !(COMMISSION_OPTIONS as readonly number[]).includes(commissionPct))
    return { ok: false, error: "Pick a commission between 10% and 30%" } as const;
  if (
    accommodation !== null &&
    !(Number.isInteger(accommodation) && accommodation >= ACCOMMODATION_MIN && accommodation <= ACCOMMODATION_MAX)
  )
    return { ok: false, error: `Accommodation must be a whole number from $${ACCOMMODATION_MIN} to $${ACCOMMODATION_MAX}` } as const;
  await prisma.employee.update({ where: { id: employeeId }, data: { dailyBase, commissionPct, accommodation } });
  revalidatePath("/payroll");
  return { ok: true } as const;
}

// Mark a week paid (stores the amounts at that moment) or unpaid (removes the record).
// "split": part in cash (`cash`), the rest from the account, so the two always add up to the week's pay.
const PAY_METHODS = ["account", "cash", "split"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

export async function setPaid(
  employeeId: string,
  weekStart: string,
  paid: boolean,
  method: PayMethod = "account",
  cash?: number
) {
  if (!(await canManagePayroll())) return { ok: false, error: "Not allowed" } as const;
  if (!PAY_METHODS.includes(method)) return { ok: false, error: "Choose Account, Cash or Split" } as const;
  const start = dateOnlyUTC(weekStart);
  if (isNaN(start.getTime()) || start.getUTCDay() !== 1) return { ok: false, error: "Not a valid week" } as const;
  const end = addDaysUTC(start, 6);

  if (!paid) {
    await prisma.weeklyPayroll.deleteMany({ where: { employeeId, weekStartDate: start } });
    refreshPaidViews();
    return { ok: true } as const;
  }

  // Recalculate from the database rather than trusting the page
  const [employee, sales, extras] = await Promise.all([
    prisma.employee.findUnique({ where: { id: employeeId }, select: { dailyBase: true, commissionPct: true, accommodation: true } }),
    prisma.employeeSale.findMany({
      where: { employeeId, dailySale: { date: { gte: start, lte: end } } },
      select: { amount: true, dailySale: { select: { date: true } } },
    }),
    prisma.payrollExtra.aggregate({ where: { employeeId, weekStart: start }, _sum: { amount: true } }),
  ]);
  if (!employee) return { ok: false, error: "Employee not found" } as const;
  const work = weeklyWork(sales.map((s) => ({ employeeId, date: s.dailySale.date, amount: s.amount })), [start])[employeeId]?.[weekStart];
  const extraTotal = extras._sum.amount ?? 0;
  const pay = weeklyPay(work, employee.dailyBase, employee.commissionPct, employee.accommodation);
  const parts = weeklyPayParts(work, employee.dailyBase, employee.commissionPct);
  // A week with extra payments but no days worked pays just the extras (no accommodation taken off)
  if (work && (pay === null || !parts))
    return { ok: false, error: "Set the rates first" } as const;
  if (!work && extraTotal <= 0) return { ok: false, error: "Nothing to pay that week" } as const;
  // Deductions can take a week below $0: nothing to pay, so it can't be marked paid
  if ((pay ?? 0) + extraTotal <= 0) return { ok: false, error: "This week's pay is $0 or less, so there's nothing to pay" } as const;
  const total = (pay ?? 0) + extraTotal;
  // Split: the cash part must leave something for the account (otherwise it isn't a split)
  const cashPart = typeof cash === "number" ? Math.round(cash * 100) / 100 : NaN;
  if (method === "split" && !(Number.isFinite(cashPart) && cashPart > 0 && cashPart < Math.round(total * 100) / 100))
    return { ok: false, error: `Cash must be more than $0 and less than ${moneyCents(total)}` } as const;

  const amounts = {
    weekEndDate: end,
    // Base for days under the sales minimum; commission (only) for days at or over it
    baseAmount: parts?.base ?? 0,
    salesTotal: work?.sales ?? 0,
    commissionAmount: parts?.commission ?? 0,
    bonusAmount: extraTotal,
    deductions: accommodationFor(work?.days ?? 0, employee.accommodation),
    totalAmount: total,
    status: "paid",
    paidAt: new Date(),
    paymentMethod: method,
    cashAmount: method === "split" ? cashPart : method === "cash" ? total : 0,
  };
  await prisma.weeklyPayroll.upsert({
    where: { employeeId_weekStartDate: { employeeId, weekStartDate: start } },
    create: { employeeId, weekStartDate: start, ...amounts },
    update: amounts,
  });
  refreshPaidViews();
  return { ok: true } as const;
}

async function isPaid(employeeId: string, weekStart: Date) {
  const row = await prisma.weeklyPayroll.findUnique({
    where: { employeeId_weekStartDate: { employeeId, weekStartDate: weekStart } },
    select: { status: true },
  });
  return row?.status === "paid";
}

// Extra payments (bonus, refund, ...) and deductions (negative, e.g. an earlier overpayment) on a person's week.
// Reason required. A week's pay can go below $0; it just can't be marked paid then.
export async function addExtra(employeeId: string, weekStart: string, amount: number, reason: string) {
  if (!(await canManagePayroll())) return { ok: false, error: "Not allowed" } as const;
  const start = dateOnlyUTC(weekStart);
  if (isNaN(start.getTime()) || start.getUTCDay() !== 1) return { ok: false, error: "Not a valid week" } as const;
  const value = Math.round(amount); // whole dollars
  if (!Number.isFinite(value) || value === 0 || Math.abs(value) > 100000) return { ok: false, error: "Enter an amount other than $0" } as const;
  const why = reason.trim().slice(0, 200);
  if (!why) return { ok: false, error: "Add a reason" } as const;
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true } });
  if (!employee) return { ok: false, error: "Employee not found" } as const;
  if (await isPaid(employeeId, start)) return { ok: false, error: "This week is paid. Unmark it first." } as const;
  const extra = await prisma.payrollExtra.create({ data: { employeeId, weekStart: start, amount: value, reason: why } });
  revalidatePath("/payroll");
  return { ok: true, extra: { id: extra.id, amount: extra.amount, reason: extra.reason } } as const;
}

export async function removeExtra(id: string) {
  if (!(await canManagePayroll())) return { ok: false, error: "Not allowed" } as const;
  const extra = await prisma.payrollExtra.findUnique({ where: { id } });
  if (!extra) return { ok: true } as const;
  if (await isPaid(extra.employeeId, extra.weekStart)) return { ok: false, error: "This week is paid. Unmark it first." } as const;
  await prisma.payrollExtra.delete({ where: { id } });
  revalidatePath("/payroll");
  return { ok: true } as const;
}
