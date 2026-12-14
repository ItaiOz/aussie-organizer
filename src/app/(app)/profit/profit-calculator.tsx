"use client";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type PlanInputs, type ProfitBreakdown, paidStatus, profitFor, sumBreakdowns } from "@/lib/profit";
import { savePlans } from "./actions";

export type CentreRow = {
  id: string;
  name: string;
  salesSoFar: number;
  reports: number;
  bookings: { date: string; title: string; amount: number }[];
  centreCost: number;
  avgPerDay: number;
  daysLeft: number;
  plan: PlanInputs;
  bookingTotal: number | null;
  savedAt: string | null;
};

// Everything typed on a card, as the input strings
type Draft = Record<keyof PlanInputs | "bookingTotal", string>;
type Saved = {
  plan: PlanInputs;
  bookingTotal: number | null;
  at: string | null;
};

const COST_FIELDS: {
  key: Exclude<keyof PlanInputs, "projectedSales">;
  label: string;
}[] = [
  { key: "accommodation", label: "Accommodation" },
  { key: "car", label: "Car rental" },
  { key: "petrol", label: "Petrol" },
  { key: "other", label: "Other" },
];

const str = (n: number | null) => (n ? String(n) : "");
const toDraft = (p: PlanInputs, bookingTotal: number | null): Draft => ({
  projectedSales: str(p.projectedSales),
  accommodation: str(p.accommodation),
  car: str(p.car),
  petrol: str(p.petrol),
  other: str(p.other),
  bookingTotal: str(bookingTotal),
});
const num = (s: string) => {
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const planOf = (d: Draft): PlanInputs => ({
  projectedSales: num(d.projectedSales),
  accommodation: num(d.accommodation),
  car: num(d.car),
  petrol: num(d.petrol),
  other: num(d.other),
});
const bookingOf = (d: Draft) => (num(d.bookingTotal) > 0 ? num(d.bookingTotal) : null);
const isDirty = (d: Draft, s: Saved) => {
  const p = planOf(d);
  const plan = (Object.keys(p) as (keyof PlanInputs)[]).some((k) => Math.round(p[k]) !== Math.round(s.plan[k]));
  return plan || Math.round(bookingOf(d) ?? 0) !== Math.round(s.bookingTotal ?? 0);
};

// Built from parts, not toLocaleString: the server and browsers join date and time differently
// ("14 Dec at 11:04 pm" vs "14 Dec, 11:04 pm"), which breaks hydration.
const savedLabel = (iso: string) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Brisbane",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value])
  );
  return `${parts.day} ${parts.month}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toLowerCase()}`;
};
const pctLabel = (m: number | null) => (m === null ? "—" : `${Math.round(m * 100)}%`);
const tone = (n: number) => (n < 0 ? "text-rose-600" : "text-emerald-700");

export function ProfitCalculator({
  rows,
  unmatched,
}: {
  rows: CentreRow[];
  unmatched: { date: string; title: string; amount: number }[];
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, toDraft(r.plan, r.bookingTotal)])),
  );
  const [saved, setSaved] = useState<Record<string, Saved>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, { plan: r.plan, bookingTotal: r.bookingTotal, at: r.savedAt }])),
  );
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  const breakdowns = useMemo(
    () => Object.fromEntries(rows.map((r) => [r.id, profitFor(r.salesSoFar, r.centreCost, planOf(drafts[r.id]))])),
    [rows, drafts],
  ) as Record<string, ProfitBreakdown>;
  const total = sumBreakdowns(Object.values(breakdowns));
  const unsavedCount = rows.filter((r) => isDirty(drafts[r.id], saved[r.id])).length;
  const allOpen = open.size === rows.length;

  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // Tapping a centre in the summary opens its card and brings it into view
  const openAndShow = (id: string) => {
    setOpen((o) => new Set(o).add(id));
    requestAnimationFrame(() => document.getElementById(`centre-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  if (rows.length === 0) return <p className="text-sm text-zinc-500">No booked centres yet.</p>;

  return (
    // Phones: total, summaries, cards (one column). Wide screens: total + cards on the left, summaries on the right.
    <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <Card className="lg:col-start-1">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">All centres to Christmas</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Income" value={money(total.income)} />
            <Stat label="Costs" value={money(total.costs)} />
            <Stat label="Profit" value={money(total.profit)} className={tone(total.profit)} />
            <Stat label="Margin" value={pctLabel(total.margin)} className={tone(total.profit)} />
          </div>
          {unsavedCount > 0 && (
            <p className="mt-3 text-xs text-amber-700">
              Includes unsaved changes for {unsavedCount} {unsavedCount === 1 ? "centre" : "centres"}.
            </p>
          )}
        </CardContent>
      </Card>

      <aside className="space-y-4 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <Summary rows={rows} breakdowns={breakdowns} total={total} drafts={drafts} onPick={openAndShow} />
      </aside>

      <div className="space-y-4 lg:col-start-1">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-medium text-zinc-500">{rows.length} centres</h2>
          <button
            type="button"
            className="text-sm font-medium text-sky-700"
            onClick={() => setOpen(allOpen ? new Set() : new Set(rows.map((r) => r.id)))}
          >
            {allOpen ? "Close all" : "Open all"}
          </button>
        </div>

        {rows.map((r) => (
          <CentreCard
            key={r.id}
            row={r}
            draft={drafts[r.id]}
            saved={saved[r.id]}
            b={breakdowns[r.id]}
            open={open.has(r.id)}
            onToggle={() => toggle(r.id)}
            onChange={(key, value) => setDrafts((d) => ({ ...d, [r.id]: { ...d[r.id], [key]: value } }))}
            onSaved={(s) => setSaved((x) => ({ ...x, [r.id]: s }))}
          />
        ))}

        {unmatched.length > 0 && (
          <div className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">
            Not counted (no centre found in the title):{" "}
            {unmatched.map((u) => `${u.title} ${money(u.amount)} (${u.date})`).join(", ")}
          </div>
        )}
      </div>
    </div>
  );
}

function CentreCard({
  row,
  draft,
  saved,
  b,
  open,
  onToggle,
  onChange,
  onSaved,
}: {
  row: CentreRow;
  draft: Draft;
  saved: Saved;
  b: ProfitBreakdown;
  open: boolean;
  onToggle: () => void;
  onChange: (key: keyof Draft, value: string) => void;
  onSaved: (s: Saved) => void;
}) {
  const [pending, start] = useTransition();
  const dirty = isDirty(draft, saved);
  const status = paidStatus(row.centreCost, bookingOf(draft));
  const suggestion = Math.round(row.avgPerDay * row.daysLeft);
  const days = `${row.daysLeft} ${row.daysLeft === 1 ? "day" : "days"} left`;

  const save = () =>
    start(async () => {
      const plan = planOf(draft);
      const bookingTotal = bookingOf(draft);
      const res = await savePlans([{ centerId: row.id, plan, bookingTotal }]);
      if (!res.ok) return void toast.error(res.error);
      onSaved({ plan, bookingTotal, at: res.savedAt[row.id] ?? null });
      toast.success(`Saved ${row.name}`);
    });

  // Fully paid only when the payments cover the booking total; with no total entered it isn't confirmed, so not fully paid
  const fullyPaid = !!status?.fullyPaid;
  // Says "booking" so it can't be read as the income being unpaid
  const statusText = fullyPaid ? "Booking fully paid" : status ? `Booking not fully paid · ${money(status.left)} left` : "Booking not fully paid";
  const statusTone = fullyPaid ? "text-emerald-700" : "text-amber-700";

  return (
    <Card id={`centre-${row.id}`} className={cn("scroll-mt-4 overflow-hidden", dirty && "ring-1 ring-amber-300")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-zinc-50"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
            <ChevronDown
              className={cn("h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-300", !open && "-rotate-90")}
            />
            {row.name}
          </div>
          <div className="mt-0.5 pl-5 text-xs text-zinc-500">
            Income {money(b.income)} · <span className={statusTone}>{statusText}</span>
            {dirty && <span className="text-amber-700"> · unsaved</span>}
          </div>
        </div>
        <div className={cn("shrink-0 text-right font-semibold tabular-nums", tone(b.profit))}>
          {money(b.profit)}
          <span className="block text-xs font-medium">{pctLabel(b.margin)}</span>
        </div>
      </button>

      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden" inert={!open}>
          <CardContent className="space-y-1 border-t border-zinc-100 pt-3 text-sm">
            <Line
              label={`Sales so far (${row.reports} ${row.reports === 1 ? "report" : "reports"})`}
              value={money(row.salesSoFar)}
            />
            <Field
              id={`${row.id}-projected`}
              label={`Projected sales to Christmas (${days})`}
              value={draft.projectedSales}
              onChange={(v) => onChange("projectedSales", v)}
            />
            {suggestion > 0 && (
              <p className="-mt-1 pb-1 text-right text-xs text-zinc-500">
                ~{money(row.avgPerDay)}/day × {row.daysLeft} = {money(suggestion)}{" "}
                <button
                  type="button"
                  className="font-medium text-sky-700 underline underline-offset-2"
                  onClick={() => onChange("projectedSales", String(suggestion))}
                >
                  Use
                </button>
              </p>
            )}
            <Line label="Income" value={money(b.income)} strong border />

            <details className="group py-1.5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                <span className="flex items-center gap-1 text-zinc-700">
                  <ChevronRight className="h-3.5 w-3.5 text-zinc-400 transition-transform group-open:rotate-90" />− Centre cost{" "}
                  <span className={cn("text-xs font-medium", statusTone)}>
                    {fullyPaid ? "Fully paid" : "Not fully paid"}
                  </span>
                </span>
                <span className="tabular-nums">{money(b.centreCost)}</span>
              </summary>
              <ul className="mt-1 space-y-0.5 pl-5 text-xs text-zinc-500">
                {row.bookings.length === 0 && <li>No “Centre bookings” expenses found for this centre.</li>}
                {row.bookings.map((l, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>
                      {l.date} · {l.title}
                    </span>
                    <span className="tabular-nums">{money(l.amount)}</span>
                  </li>
                ))}
              </ul>
            </details>
            <div className="pl-5">
              <Field
                id={`${row.id}-booking`}
                label="Booking total"
                hint={status && !status.fullyPaid ? `${money(status.left)} still to pay (not counted below)` : undefined}
                value={draft.bookingTotal}
                onChange={(v) => onChange("bookingTotal", v)}
                small
              />
            </div>
            <Line label="− Stock 20%" value={money(b.stock)} />
            <Line label="− Employees 20%" value={money(b.staff)} />
            <Line label="− GST 10% (included in sales)" value={money(b.gst)} />
            {COST_FIELDS.map((f) => (
              <Field
                key={f.key}
                id={`${row.id}-${f.key}`}
                label={`− ${f.label}`}
                value={draft[f.key]}
                onChange={(v) => onChange(f.key, v)}
              />
            ))}
            <div className="flex items-center justify-between gap-3 border-t border-zinc-200 pt-3 text-base font-semibold">
              <span>Projected profit</span>
              <span className={cn("tabular-nums", tone(b.profit))}>
                {money(b.profit)} <span className="text-sm font-medium">{pctLabel(b.margin)}</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-3">
              <span className="text-xs text-zinc-500">
                {dirty ? (
                  <span className="text-amber-700">Unsaved changes</span>
                ) : saved.at ? (
                  `Saved ${savedLabel(saved.at)}`
                ) : (
                  "Not saved yet"
                )}
              </span>
              <Button onClick={save} disabled={pending || !dirty} className="min-w-24">
                {pending ? "Saving…" : "Save"}
              </Button>
            </div>
          </CardContent>
        </div>
      </div>
    </Card>
  );
}

// Where each dollar of income goes. Same blue/orange as the other charts, then distinct hues.
const SHARES: { key: string; label: string; color: string }[] = [
  { key: "stock", label: "Stock", color: "#2a78d6" },
  { key: "staff", label: "Employees", color: "#eb6834" },
  { key: "gst", label: "GST", color: "#8b5cf6" },
  { key: "centre", label: "Centre cost", color: "#d4a017" },
  { key: "own", label: "Your costs", color: "#71717a" },
  { key: "profit", label: "Profit", color: "#059669" },
];

function Summary({
  rows,
  breakdowns,
  total,
  drafts,
  onPick,
}: {
  rows: CentreRow[];
  breakdowns: Record<string, ProfitBreakdown>;
  total: ProfitBreakdown;
  drafts: Record<string, Draft>;
  onPick: (id: string) => void;
}) {
  // Rank by profit in dollars, or by margin (profit as a % of the centre's income)
  const [by, setBy] = useState<"dollars" | "percent">("dollars");
  const value = (id: string) => (by === "dollars" ? breakdowns[id].profit : (breakdowns[id].margin ?? 0));
  const ranked = [...rows].sort((a, b) => value(b.id) - value(a.id));
  const maxAbs = Math.max(by === "dollars" ? 1 : 0.01, ...rows.map((r) => Math.abs(value(r.id))));

  const own = total.accommodation + total.car + total.petrol + total.other;
  const parts: Record<string, number> = {
    stock: total.stock,
    staff: total.staff,
    gst: total.gst,
    centre: total.centreCost,
    own,
    profit: Math.max(0, total.profit),
  };
  const share = (n: number) => (total.income > 0 ? n / total.income : 0);

  const statuses = rows.map((r) => ({ r, st: paidStatus(r.centreCost, bookingOf(drafts[r.id])) }));
  const fully = statuses.filter((x) => x.st?.fullyPaid);
  const notFully = statuses.filter((x) => !x.st?.fullyPaid);
  const notSet = statuses.filter((x) => !x.st);
  const owed = statuses.reduce((a, x) => a + (x.st?.left ?? 0), 0);

  return (
    <>
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 pb-2">
          <CardTitle className="text-base">Profit by centre</CardTitle>
          <div className="grid grid-cols-2 rounded-md bg-zinc-100 p-0.5 text-xs" role="radiogroup" aria-label="Rank by">
            {(["dollars", "percent"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={by === k}
                onClick={() => setBy(k)}
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  by === k ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"
                )}
              >
                {k === "dollars" ? "$" : "%"}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {ranked.map((r) => {
            const p = breakdowns[r.id].profit;
            const v = value(r.id);
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onPick(r.id)}
                className="grid w-full grid-cols-[7.5rem_1fr_auto] items-center gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-zinc-50"
                aria-label={`${r.name}: ${money(p)} profit, ${pctLabel(breakdowns[r.id].margin)} margin. Open its card`}
              >
                <span className="truncate text-zinc-700">{r.name}</span>
                <span className="h-3 rounded-sm bg-zinc-100">
                  <span
                    className="block h-full rounded-sm transition-[width] duration-300"
                    style={{
                      width: `${(Math.abs(v) / maxAbs) * 100}%`,
                      background: p < 0 ? "#e11d48" : "#2a78d6",
                    }}
                  />
                </span>
                <span className={cn("w-16 text-right font-medium tabular-nums", tone(p))}>
                  {by === "dollars" ? money(p) : pctLabel(breakdowns[r.id].margin)}
                </span>
              </button>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Where the income goes</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex h-4 overflow-hidden rounded-sm bg-zinc-100" role="img" aria-label="Share of income by cost">
            {SHARES.map((x) =>
              parts[x.key] > 0 ? (
                <span
                  key={x.key}
                  className="h-full transition-[width] duration-300"
                  style={{
                    width: `${share(parts[x.key]) * 100}%`,
                    background: x.color,
                  }}
                />
              ) : null,
            )}
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            {SHARES.map((x) => (
              <li key={x.key} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-zinc-600">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.color }} />
                  {x.label}
                </span>
                <span className="tabular-nums text-zinc-900">
                  {x.key === "profit" && total.profit < 0 ? (
                    <span className="text-rose-600">{money(total.profit)}</span>
                  ) : (
                    `${Math.round(share(parts[x.key]) * 100)}%`
                  )}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Bookings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <PaidGroup label="Fully paid" tone="text-emerald-700" items={fully.map((x) => ({ id: x.r.id, name: x.r.name }))} onPick={onPick} />
          <PaidGroup
            label="Not fully paid"
            tone="text-amber-700"
            items={notFully.map((x) => ({
              id: x.r.id,
              name: x.r.name,
              note: x.st ? `${money(x.st.left)} left` : `${money(x.r.centreCost)} paid · booking total not set`,
            }))}
            onPick={onPick}
          />
          <div className="flex items-center justify-between gap-3 border-t border-zinc-200 pt-2 font-semibold">
            <span>Still owed</span>
            <span className={cn("tabular-nums", owed > 0 && "text-amber-700")}>{money(owed)}</span>
          </div>
          {notSet.length > 0 && <p className="text-xs text-zinc-500">Still owed only counts centres with a booking total.</p>}
        </CardContent>
      </Card>
    </>
  );
}

// One status in the Bookings card: the count, then the centres (tap one to open its card)
function PaidGroup({
  label,
  tone: color,
  items,
  onPick,
}: {
  label: string;
  tone: string;
  items: { id: string; name: string; note?: string }[];
  onPick: (id: string) => void;
}) {
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className={cn("font-medium", color)}>{label}</span>
        <span className="tabular-nums">{items.length}</span>
      </div>
      {items.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs text-zinc-600">
          {items.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => onPick(i.id)} className="flex w-full justify-between gap-3 text-left hover:text-zinc-900">
                <span>{i.name}</span>
                {i.note && <span className="tabular-nums text-zinc-500">{i.note}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={cn("text-lg font-semibold tabular-nums", className)}>{value}</div>
    </div>
  );
}

function Line({ label, value, strong, border }: { label: string; value: string; strong?: boolean; border?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 py-1.5",
        border && "border-t border-zinc-200 pt-2",
        strong && "font-semibold",
      )}
    >
      <span className={strong ? "text-zinc-900" : "text-zinc-700"}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  value,
  onChange,
  small,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  small?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <label htmlFor={id} className={small ? "text-xs text-zinc-500" : "text-zinc-700"}>
        {label}
        {hint && <span className="block text-xs text-amber-700">{hint}</span>}
      </label>
      <div className={cn("relative shrink-0", small ? "w-28" : "w-32")}>
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400">$</span>
        <Input
          id={id}
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          placeholder="0"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn("pl-6 text-right tabular-nums", small && "h-8 text-sm")}
        />
      </div>
    </div>
  );
}
