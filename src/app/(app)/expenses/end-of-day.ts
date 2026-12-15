import { prisma } from "@/lib/prisma";
import { businessTodayUTC, money } from "@/lib/format";
import { dayLabel } from "@/lib/season";
import { endOfDayWeeks, isFuel, END_OF_DAY_CATEGORY } from "@/lib/metrics";

export type EndOfDayLine = {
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

// Calculated, read-only lines from the expenses staff enter on daily reports (paid from the day's cash):
// fuel goes to Petrol, one line each; everything else rolls up into one End-of-day line per week.
export async function endOfDayExpenseLines(): Promise<EndOfDayLine[]> {
  const items = await prisma.dailySaleExpense.findMany({
    select: { id: true, title: true, amount: true, dailySale: { select: { date: true, center: { select: { name: true } } } } },
  });
  const fuel = items.filter((i) => isFuel(i.title));
  const rest = items.filter((i) => !isFuel(i.title));

  const fuelLines: EndOfDayLine[] = fuel.map((i) => ({
    id: `end-of-day-fuel-${i.id}`,
    title: `${i.dailySale.center.name} – ${i.title} (from envelope)`,
    amount: i.amount,
    category: "Petrol",
    paidBy: "Cash",
    datePaid: i.dailySale.date,
    notes: "Entered on the daily report",
    auto: true,
    autoTip: "Fuel paid from the centre's cash, entered on that day's daily report. To change it, edit the expense on that report.",
  }));

  const weeks = endOfDayWeeks(
    rest.map((i) => ({ date: i.dailySale.date, centre: i.dailySale.center.name, amount: i.amount })),
    businessTodayUTC()
  );
  const weekLines: EndOfDayLine[] = weeks.map((w) => ({
    id: `end-of-day-${w.weekStart.toISOString().slice(0, 10)}`,
    title: `End-of-day expenses (cash) · ${dayLabel(w.weekStart)} – ${dayLabel(w.weekEnd)}${w.inProgress ? " (in progress)" : ""}`,
    amount: w.amount,
    category: END_OF_DAY_CATEGORY,
    paidBy: "Cash",
    datePaid: w.weekEnd,
    notes: w.byCentre.map((c) => `${c.centre} ${money(c.amount)}`).join(" · "),
    auto: true,
    autoTip:
      "Calculated every week from the expenses staff enter on their daily reports (fuel is listed under Petrol). To change it, edit the expense on that day's report.",
  }));
  return [...fuelLines, ...weekLines];
}
