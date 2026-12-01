"use server";
import { revalidatePath } from "next/cache";
import { auth } from "../../../../auth";
import { prisma } from "@/lib/prisma";
import { dateOnlyUTC } from "@/lib/format";

async function canManage() {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  return !!session?.user && role !== "staff";
}

// Hide a "Missing salesperson entries" week for a person. Dismissing again (after it got worse)
// updates the saved count and reason.
export async function dismissMissingWeek(employeeId: string, weekStart: string, daysMissing: number, reason: string) {
  if (!(await canManage())) return { ok: false, error: "Not allowed" } as const;
  const week = dateOnlyUTC(weekStart);
  if (isNaN(week.getTime()) || week.getUTCDay() !== 1) return { ok: false, error: "Not a valid week" } as const;
  if (!Number.isInteger(daysMissing) || daysMissing < 0 || daysMissing > 7)
    return { ok: false, error: "Not a valid number of days" } as const;
  const note = reason.trim().slice(0, 200) || null;
  await prisma.attendanceDismissal.upsert({
    where: { employeeId_weekStart: { employeeId, weekStart: week } },
    create: { employeeId, weekStart: week, daysMissing, reason: note },
    update: { daysMissing, reason: note, createdAt: new Date() },
  });
  revalidatePath("/employees");
  return { ok: true } as const;
}

// Bring a dismissed week back.
export async function restoreMissingWeek(id: string) {
  if (!(await canManage())) return { ok: false, error: "Not allowed" } as const;
  await prisma.attendanceDismissal.deleteMany({ where: { id } });
  revalidatePath("/employees");
  return { ok: true } as const;
}
