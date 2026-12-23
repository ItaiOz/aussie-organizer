// Booking helpers. A booking runs from its first to its last day (calendar dates, UTC midnight).
import { addDaysUTC, dayLabel, type Season } from "./season";

export type Span = { from: Date; to: Date };

export const coversDay = (b: Span, d: Date) => b.from <= d && d <= b.to;

export const bookingLabel = (b: Span) => `${dayLabel(b.from)} – ${dayLabel(b.to)}`;

// Days the centre is booked within the season, from `after` (exclusive) on, skipping Christmas Day
// (centres are closed). Used for the profit calculator's expected sales.
export function bookedDaysLeft(bookings: Span[], season: Season, after: Date) {
  const days = new Set<string>();
  for (const b of bookings) {
    const from = b.from > season.from ? b.from : season.from;
    const to = b.to < season.to ? b.to : season.to;
    for (let d = from; d <= to; d = addDaysUTC(d, 1)) {
      if (d <= after) continue;
      if (d.getUTCMonth() === 11 && d.getUTCDate() === 25) continue;
      days.add(d.toISOString().slice(0, 10));
    }
  }
  return days.size;
}
