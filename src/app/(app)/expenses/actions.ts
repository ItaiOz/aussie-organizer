"use server";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { dateOnlyUTC, wholeDollars } from "@/lib/format";
import { BOOKINGS_CATEGORY, EXPENSE_CATEGORIES, EXPENSE_PAID_BY } from "./categories";

type ExpenseInput = {
  title: string;
  amount: number;
  category: string;
  paidBy: string;
  datePaid: string;
  notes: string | null;
  // Centre bookings only
  bookingId: string | null;
  coversFrom: string | null;
  coversTo: string | null;
  countsNextSeason: boolean;
};

async function validate(args: ExpenseInput): Promise<string | null> {
  if (!args.title.trim()) return "Title required";
  if (isNaN(args.amount) || wholeDollars(args.amount) <= 0) return "Amount must be at least $1";
  if (!(EXPENSE_CATEGORIES as readonly string[]).includes(args.category)) return "Pick a category";
  if (!(EXPENSE_PAID_BY as readonly string[]).includes(args.paidBy)) return "Pick who paid";
  if (!args.datePaid) return "Date required";
  if (args.category === BOOKINGS_CATEGORY) {
    if (!args.bookingId) return "Pick the booking this pays for";
    const b = await prisma.booking.findUnique({ where: { id: args.bookingId } });
    if (!b) return "That booking no longer exists";
    if (!args.coversFrom || !args.coversTo) return "Fill in both Paying for dates";
    const from = dateOnlyUTC(args.coversFrom);
    const to = dateOnlyUTC(args.coversTo);
    if (from > to) return "Paying for: the first date is after the last";
    if (from < b.from || to > b.to) return "Paying for has to be within the booking's dates";
  }
  return null;
}

async function toData(args: ExpenseInput) {
  let booking = { bookingId: null as string | null, coversFrom: null as Date | null, coversTo: null as Date | null };
  if (args.category === BOOKINGS_CATEGORY && args.bookingId) {
    const b = (await prisma.booking.findUnique({ where: { id: args.bookingId } }))!;
    const from = dateOnlyUTC(args.coversFrom!);
    const to = dateOnlyUTC(args.coversTo!);
    // The whole booking is stored as no range, so it follows the booking if its dates change
    const whole = from.getTime() === b.from.getTime() && to.getTime() === b.to.getTime();
    booking = { bookingId: b.id, coversFrom: whole ? null : from, coversTo: whole ? null : to };
  }
  return {
    title: args.title.trim(),
    amount: wholeDollars(args.amount),
    category: args.category,
    paidBy: args.paidBy,
    datePaid: dateOnlyUTC(args.datePaid),
    notes: args.notes,
    countsNextSeason: args.category !== BOOKINGS_CATEGORY && !!args.countsNextSeason,
    ...booking,
  };
}

export async function createExpense(args: ExpenseInput) {
  const error = await validate(args);
  if (error) return { ok: false, error } as const;

  await prisma.expense.create({ data: await toData(args) });

  revalidatePath("/expenses");
  revalidatePath("/profit");
  return { ok: true } as const;
}

export async function updateExpense(id: string, args: ExpenseInput) {
  if (!id) return { ok: false, error: "Missing id" } as const;
  const error = await validate(args);
  if (error) return { ok: false, error } as const;

  await prisma.expense.update({ where: { id }, data: await toData(args) });

  revalidatePath("/expenses");
  revalidatePath("/profit");
  return { ok: true } as const;
}

export async function deleteExpense(id: string) {
  if (!id) return { ok: false, error: "Missing id" } as const;
  await prisma.expense.delete({ where: { id } });
  revalidatePath("/expenses");
  revalidatePath("/profit");
  return { ok: true } as const;
}
