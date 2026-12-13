import { format, startOfWeek, endOfWeek } from "date-fns";

// Amounts show as whole dollars across the app (rounded); cents are still stored and summed exactly.
const AUD = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  maximumFractionDigits: 0,
});
const AUD_CENTS = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  minimumFractionDigits: 2,
});

export function money(n: number | null | undefined) {
  return AUD.format(n ?? 0);
}

// Signed amount for extras and deductions: +$50 / −$300
export const signedMoney = (n: number) => `${n < 0 ? "−" : "+"}${money(Math.abs(n))}`;

// With cents, only where a difference under $1 matters (e.g. paid vs current pay)
export function moneyCents(n: number | null | undefined) {
  return AUD_CENTS.format(n ?? 0);
}

export function pct(n: number | null | undefined) {
  return `${((n ?? 0) * 100).toFixed(1)}%`;
}

export function fmtDate(d: Date | string | null | undefined, p = "dd MMM yyyy") {
  if (!d) return "—";
  return format(typeof d === "string" ? new Date(d) : d, p);
}

export function weekRange(date: Date) {
  return {
    start: startOfWeek(date, { weekStartsOn: 1 }),
    end: endOfWeek(date, { weekStartsOn: 1 }),
  };
}

export function isoWeekKey(date: Date) {
  const { start } = weekRange(date);
  return format(start, "yyyy-MM-dd");
}

// Parse a yyyy-MM-dd form value as a calendar date at UTC midnight, so the
// stored value is identical no matter which timezone the server runs in.
export function dateOnlyUTC(s: string) {
  return new Date(s.slice(0, 10));
}

// Today's calendar date where the business runs (Queensland), as UTC midnight
// to match how sale dates are stored.
export function businessTodayUTC() {
  return businessDateUTC(new Date());
}

// The Brisbane calendar date of a moment in time, as UTC midnight.
export function businessDateUTC(at: Date) {
  return dateOnlyUTC(new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Brisbane" }).format(at));
}

// Current hour (0-23) in Brisbane.
export function businessHour() {
  return Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Brisbane", hour: "numeric", hourCycle: "h23" }).format(new Date()));
}

// Amounts are stored in whole dollars: forms accept cents, saving rounds half up ($97.50 → $98, $97.49 → $97)
export const wholeDollars = (n: number) => Math.round(n);
