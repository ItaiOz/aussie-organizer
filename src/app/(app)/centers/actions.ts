"use server";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { dateOnlyUTC } from "@/lib/format";

const VALID_STATUSES = ["need_to_contact", "contacted", "booked"] as const;
type Status = (typeof VALID_STATUSES)[number];

function isStatus(v: string): v is Status {
  return (VALID_STATUSES as readonly string[]).includes(v);
}

function parseFormData(fd: FormData) {
  const name = String(fd.get("name") ?? "").trim();
  const statusRaw = String(fd.get("status") ?? "need_to_contact");
  const status: Status = isStatus(statusRaw) ? statusRaw : "need_to_contact";
  return {
    name,
    status,
    region: String(fd.get("region") ?? "").trim() || null,
    contactName: String(fd.get("contactName") ?? "").trim() || null,
    notes: String(fd.get("notes") ?? "").trim() || null,
  };
}

// Every page that shows bookings
function revalidateBookings() {
  for (const p of ["/centers", "/profit", "/dashboard", "/sales", "/expenses", "/employees", "/entry"]) revalidatePath(p);
}

export async function createCenter(fd: FormData) {
  const data = parseFormData(fd);
  if (!data.name) return { ok: false, error: "Name is required" } as const;
  // Optional first booking, from the same form
  const booking = parseBooking(fd);
  if (booking && "error" in booking) return { ok: false, error: booking.error } as const;
  await prisma.shoppingCenter.create({
    data: { ...data, ...(booking ? { status: "booked", bookings: { create: booking } } : {}) },
  });
  revalidateBookings();
  return { ok: true } as const;
}

// ---- Bookings (a centre can have several)

function parseBooking(fd: FormData): { from: Date; to: Date; total: number | null } | { error: string } | null {
  const fromStr = String(fd.get("bookingFrom") ?? "").trim();
  const toStr = String(fd.get("bookingTo") ?? "").trim();
  const totalStr = String(fd.get("bookingTotal") ?? "").trim();
  if (!fromStr && !toStr && !totalStr) return null;
  if (!fromStr || !toStr) return { error: "A booking needs both its first and last day" };
  const from = dateOnlyUTC(fromStr);
  const to = dateOnlyUTC(toStr);
  if (isNaN(from.getTime()) || isNaN(to.getTime())) return { error: "Invalid booking date" };
  if (from > to) return { error: "The booking's first day is after its last day" };
  const total = totalStr ? Number(totalStr) : null;
  if (total !== null && !(Number.isFinite(total) && total >= 0 && total <= 10_000_000)) return { error: "Booking total must be $0 or more" };
  return { from, to, total };
}

export async function saveBooking(centerId: string, bookingId: string | null, fd: FormData) {
  const b = parseBooking(fd);
  if (!b) return { ok: false, error: "Fill in the booking's dates" } as const;
  if ("error" in b) return { ok: false, error: b.error } as const;
  if (bookingId) {
    // Payments for part of the booking have to stay inside its dates
    const outside = await prisma.expense.count({
      where: { bookingId, OR: [{ coversFrom: { lt: b.from } }, { coversTo: { gt: b.to } }] },
    });
    if (outside) return { ok: false, error: "A payment for this booking covers days outside the new dates. Change that payment first." } as const;
    await prisma.booking.update({ where: { id: bookingId }, data: b });
  } else {
    await prisma.booking.create({ data: { ...b, centerId } });
    await prisma.shoppingCenter.update({ where: { id: centerId }, data: { status: "booked" } });
  }
  revalidateBookings();
  return { ok: true } as const;
}

// Payments attached to it stay as expenses, just no longer attached to a booking
export async function deleteBooking(bookingId: string) {
  await prisma.booking.delete({ where: { id: bookingId } });
  revalidateBookings();
  return { ok: true } as const;
}

export async function updateCenter(id: string, fd: FormData) {
  const data = parseFormData(fd);
  if (!data.name) return { ok: false, error: "Name is required" } as const;
  await prisma.shoppingCenter.update({ where: { id }, data });
  revalidateBookings();
  return { ok: true } as const;
}

export async function deleteCenter(id: string) {
  await prisma.$transaction([
    prisma.dailySale.deleteMany({ where: { centerId: id } }),
    prisma.shoppingCenter.delete({ where: { id } }),
  ]);
  revalidatePath("/centers");
  revalidatePath("/sales");
  revalidatePath("/dashboard");
  return { ok: true } as const;
}

// Moving on the board only changes the pipeline status. "booked" (the Previous bookings column)
// needs a booking; being booked in a season comes from the bookings themselves.
export async function moveCenter(args: { id: string; toStatus: string; toIndex: number }) {
  if (!isStatus(args.toStatus)) return { ok: false, error: "Invalid status" } as const;
  if (args.toStatus === "booked" && !(await prisma.booking.count({ where: { centerId: args.id } })))
    return { ok: false, error: "This centre has never been booked" } as const;
  await prisma.shoppingCenter.update({
    where: { id: args.id },
    data: { status: args.toStatus },
  });
  revalidatePath("/centers");
  return { ok: true } as const;
}
