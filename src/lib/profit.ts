// Profit calculator maths, shared by the page (server) and the calculator (client).

export const STOCK_SHARE = 0.2; // stock cost, as a share of sales
export const STAFF_SHARE = 0.2; // salaries, as a share of sales
// Sales are GST-inclusive, so the GST inside them is 10/110 = 1/11 (10% on top of the pre-GST price)
export const GST_SHARE = 1 / 11;

// car = car rental. bookingTotal is for "fully paid" only; the profit uses what was actually paid.
export type PlanInputs = { projectedSales: number; accommodation: number; car: number; petrol: number; other: number };
export const EMPTY_PLAN: PlanInputs = { projectedSales: 0, accommodation: 0, car: 0, petrol: 0, other: 0 };

export type ProfitBreakdown = {
  income: number;
  centreCost: number;
  stock: number;
  staff: number;
  gst: number;
  accommodation: number;
  car: number;
  petrol: number;
  other: number;
  costs: number;
  profit: number;
  margin: number | null;
};

export function profitFor(salesSoFar: number, centreCost: number, plan: PlanInputs): ProfitBreakdown {
  const income = salesSoFar + plan.projectedSales;
  const stock = income * STOCK_SHARE;
  const staff = income * STAFF_SHARE;
  const gst = income * GST_SHARE;
  const costs = centreCost + stock + staff + gst + plan.accommodation + plan.car + plan.petrol + plan.other;
  const profit = income - costs;
  return {
    income,
    centreCost,
    stock,
    staff,
    gst,
    accommodation: plan.accommodation,
    car: plan.car,
    petrol: plan.petrol,
    other: plan.other,
    costs,
    profit,
    margin: income > 0 ? profit / income : null,
  };
}

export function sumBreakdowns(list: ProfitBreakdown[]): ProfitBreakdown {
  const keys = ["income", "centreCost", "stock", "staff", "gst", "accommodation", "car", "petrol", "other", "costs", "profit"] as const;
  const total = Object.fromEntries(keys.map((k) => [k, list.reduce((a, b) => a + b[k], 0)])) as Omit<ProfitBreakdown, "margin">;
  return { ...total, margin: total.income > 0 ? total.profit / total.income : null };
}

// "Centre bookings" expenses don't link to a centre, so match them by name in the title.
// Extra spellings seen in the data; a centre's own name always matches.
const BOOKING_ALIASES: Record<string, string[]> = {
  "Bateau Bay": ["bateu bay"],
  "Westfield Kotara": ["kotara"],
};

export function centreForBooking<T extends { name: string }>(title: string, centres: T[]): T | null {
  const t = title.toLowerCase();
  let best: { c: T; len: number } | null = null;
  for (const c of centres) {
    for (const n of [c.name.toLowerCase(), ...(BOOKING_ALIASES[c.name] ?? [])]) {
      if (t.includes(n) && (!best || n.length > best.len)) best = { c, len: n.length };
    }
  }
  return best?.c ?? null;
}

// Booking paid in full? null when the booking total hasn't been entered.
export function paidStatus(paid: number, bookingTotal: number | null) {
  if (bookingTotal === null || !(bookingTotal > 0)) return null;
  const left = bookingTotal - paid;
  return { fullyPaid: left <= 1, left: Math.max(0, left) };
}
