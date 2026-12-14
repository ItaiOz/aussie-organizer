import { money } from "@/lib/format";

// The salespeople's amounts must add up to something between the total after refunds and cash + credit,
// give or take this much. A refund may be for one of today's sales (the salesperson's amount is then net of it)
// or for a sale made on another day or at another centre (their amount then ignores it), so both ends are fine.
export const SALES_GAP_LIMIT = 100;

export function salesGap(cash: number, card: number, refund: number, salespeople: number[]) {
  const people = salespeople.reduce((a, n) => a + (Number.isFinite(n) ? n : 0), 0);
  const gross = cash + card;
  const net = gross - (Number.isFinite(refund) && refund > 0 ? refund : 0);
  // Negative: below the total after refunds. Positive: above cash + credit. Zero: in range.
  const gap = people < net ? people - net : people > gross ? people - gross : 0;
  return { people, gross, net, gap };
}

export const gapTooBig = (gap: number) => Math.abs(gap) > SALES_GAP_LIMIT;

// Message to show when the salespeople are too far out; null when it's fine.
export function salesGapError(cash: number, card: number, refund: number, salespeople: number[]): string | null {
  const { people, gross, net, gap } = salesGap(cash, card, refund, salespeople);
  if (!gapTooBig(gap)) return null;
  const against = gap > 0 ? `cash + credit (${money(gross)})` : net < gross ? `the total after refunds (${money(net)})` : `cash + credit (${money(gross)})`;
  return `Salespeople add up to ${money(people)}, which is ${money(Math.abs(gap))} ${gap < 0 ? "lower" : "higher"} than ${against}. Please check the amounts.`;
}
