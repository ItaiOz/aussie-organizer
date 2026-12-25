// Seasons are quarters. A year starts on the Monday after Christmas (so 1 Jan and the January work
// belong to the new year), Q1–Q3 are 13 weeks each and Q4 runs to the Sunday before the next year
// starts (13 weeks, sometimes 14). All dates are calendar dates at UTC midnight, Monday to Sunday weeks.
//   2027: Q1 28 Dec 2026 – 28 Mar 2027 · Q2 29 Mar – 27 Jun · Q3 28 Jun – 26 Sep · Q4 27 Sep – 26 Dec 2027
// Which season the manager pages show is picked in the sidebar (see season-server.ts).

export const DAY_MS = 24 * 60 * 60 * 1000;

// Date arithmetic on UTC-midnight calendar dates (how sale dates are stored).
export const addDaysUTC = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);
// Days the centres don't work (Christmas Day, New Year's Day): no sales, reports or attendance expected
export const isClosedDay = (d: Date) =>
  (d.getUTCMonth() === 11 && d.getUTCDate() === 25) || (d.getUTCMonth() === 0 && d.getUTCDate() === 1);

export const dayLabel = (d: Date) =>
  d.toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });

export const weekdayLabel = (d: Date) =>
  d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export type Season = {
  key: string; // "2027-Q1"
  year: number;
  quarter: 1 | 2 | 3 | 4;
  label: string; // "Q1 2027"
  from: Date; // Monday
  to: Date; // Sunday
  weeks: number;
};

// The app's data starts in Q4 2026; nothing earlier is offered.
export const FIRST_SEASON_KEY = "2026-Q4";

// First Monday on or after 26 Dec of the year before
function yearStart(year: number) {
  let d = new Date(Date.UTC(year - 1, 11, 26));
  while (d.getUTCDay() !== 1) d = addDaysUTC(d, 1);
  return d;
}

export function seasonOf(year: number, quarter: number): Season {
  const q = Math.min(4, Math.max(1, Math.trunc(quarter))) as Season["quarter"];
  const start = yearStart(year);
  const from = addDaysUTC(start, (q - 1) * 91);
  const to = q < 4 ? addDaysUTC(from, 90) : addDaysUTC(yearStart(year + 1), -1);
  return {
    key: `${year}-Q${q}`,
    year,
    quarter: q,
    label: `Q${q} ${year}`,
    from,
    to,
    weeks: Math.round((to.getTime() - from.getTime() + DAY_MS) / (7 * DAY_MS)),
  };
}

export function seasonForDate(d: Date): Season {
  const y = d.getUTCFullYear();
  const year = d >= yearStart(y + 1) ? y + 1 : y;
  const q = Math.min(4, Math.floor((d.getTime() - yearStart(year).getTime()) / DAY_MS / 91) + 1);
  return seasonOf(year, q);
}

export function seasonFromKey(key: string | null | undefined): Season | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(key ?? "");
  return m ? seasonOf(Number(m[1]), Number(m[2])) : null;
}

export const nextSeason = (s: Season) => (s.quarter === 4 ? seasonOf(s.year + 1, 1) : seasonOf(s.year, s.quarter + 1));

// Seasons offered in the picker, oldest first: from Q4 2026 to the end of the current season's year
// (in Q4, to the end of next year, for booking ahead).
export function selectableSeasons(current: Season): Season[] {
  const lastYear = current.quarter === 4 ? current.year + 1 : current.year;
  const out: Season[] = [];
  for (let s = seasonFromKey(FIRST_SEASON_KEY)!; s.year <= lastYear; s = nextSeason(s)) out.push(s);
  return out;
}

export const seasonRangeLabel = (s: Season) => `${dayLabel(s.from)} – ${dayLabel(s.to)}`;

// Does [from, to] share at least one day with the season?
export const overlapsSeason = (s: Season, from: Date, to: Date) => from <= s.to && to >= s.from;

// Gross income and other date ranges for "this season's money": the first season also takes everything
// before it (stock and booking deposits were paid months ahead).
export const expensesFrom = (s: Season) => (s.key === FIRST_SEASON_KEY ? new Date(0) : s.from);

// The season an expense belongs to: the one it was paid in, or the next one when "Count in next
// quarter" is ticked. Anything before the first season counts in the first season.
const atLeastFirst = (s: Season) => (s.from < seasonFromKey(FIRST_SEASON_KEY)!.from ? seasonFromKey(FIRST_SEASON_KEY)! : s);
export const paidSeason = (datePaid: Date) => atLeastFirst(seasonForDate(datePaid));
export const countedSeason = (datePaid: Date, countsNextSeason?: boolean) =>
  atLeastFirst(countsNextSeason ? nextSeason(seasonForDate(datePaid)) : seasonForDate(datePaid));
