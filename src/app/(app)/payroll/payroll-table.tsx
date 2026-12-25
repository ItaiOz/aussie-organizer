"use client";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Banknote, Check, Circle, CircleAlert, CircleCheck, Coins, Download, House, Landmark, Pencil, Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/tip";
import { money, moneyCents, signedMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  ACCOMMODATION_FULL_NIGHTS,
  ACCOMMODATION_MAX,
  ACCOMMODATION_MIN,
  accommodationFor,
  accommodationNights,
  COMMISSION_OPTIONS,
  DAILY_BASE_OPTIONS,
  weeklyPay,
  weeklyPayParts,
  type WeekWork,
} from "@/lib/metrics";
import { setPaid, updateRates, type PayMethod } from "./actions";
import { ExtrasDialog, type PayrollExtra } from "./extras-dialog";
import { ExportDialog } from "./export-dialog";

export type PayrollWeek = { key: string; label: string; future: boolean; current: boolean };
export type PayrollPerson = {
  id: string;
  name: string;
  dailyBase: number | null;
  commissionPct: number | null;
  accommodation: number | null;
  work: Record<string, WeekWork>;
  // cash: the part paid in cash (all of it for "cash", none for "account", part for "split")
  paid: Record<string, PaidWeek>;
  extras: Record<string, PayrollExtra[]>;
};

export type PaidWeek = { amount: number; paidAt: string; method: PayMethod; cash: number };

// How a paid week was paid, in words
function paidHow(p: PaidWeek) {
  if (p.method === "split") return `${moneyCents(p.cash)} in cash + ${moneyCents(p.amount - p.cash)} from the account`;
  return p.method === "cash" ? "in cash" : "from the account";
}

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });
const select = "h-7 rounded-md border border-zinc-300 bg-white px-1 text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-400";
const cell = "px-2 py-2 text-right tabular-nums whitespace-nowrap";
const weekEdge = "border-l border-zinc-200";
const daysCell = "px-1 py-2 text-center tabular-nums whitespace-nowrap";
// One colour per sub-column, the same in every week: a stronger shade for the header, a light tint below
const COL = {
  days: { head: "bg-slate-200 text-slate-800", cell: "bg-slate-50" },
  sales: { head: "bg-blue-100 text-blue-800", cell: "bg-blue-50/60" },
  extras: { head: "bg-lime-100 text-lime-800", cell: "bg-lime-50/60" },
  total: { head: "bg-emerald-100 text-emerald-800", cell: "bg-emerald-50/60" },
  paid: { head: "bg-amber-100 text-amber-800", cell: "bg-amber-50/60" },
} as const;
// Title row: dark band; this week blue, season total violet
const titleBand = "bg-zinc-300 text-zinc-800";
const ratePill = "inline-block rounded bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-zinc-700";
const iconButton = "rounded-md p-1";
const accomPill = "inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-rose-700";
const accomOk = (v: number | null) =>
  v === null || (Number.isInteger(v) && v >= ACCOMMODATION_MIN && v <= ACCOMMODATION_MAX);

function PaidButton({
  personId,
  name,
  week,
  weekLabel,
  pay,
  paid,
}: {
  personId: string;
  name: string;
  week: string;
  weekLabel: string;
  pay: number | null;
  paid?: PaidWeek;
}) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  // Split: the cash part typed in; the account part is the rest, so the two always add up to the pay
  const [splitting, setSplitting] = useState(false);
  const [cashText, setCashText] = useState("");
  if (!paid && (pay === null || pay <= 0))
    return pay !== null && pay < 0 ? (
      <Tip content="Pay is below $0, so there is nothing to pay this week.">
        <span className="inline-flex text-rose-300"><Circle className="h-4 w-4" /></span>
      </Tip>
    ) : (
      <span className="inline-block w-4" />
    );
  const changed = paid && pay !== null && Math.abs(paid.amount - pay) > 0.005;
  const total = Math.round((pay ?? 0) * 100) / 100;
  const cashValue = cashText.trim() === "" ? NaN : Math.round(Number(cashText) * 100) / 100;
  const splitOk = Number.isFinite(cashValue) && cashValue > 0 && cashValue < total;
  const close = () => {
    setAsking(false);
    setSplitting(false);
    setCashText("");
  };
  const save = (next: boolean, method?: PayMethod, cash?: number) =>
    start(async () => {
      const res = await setPaid(personId, week, next, method, cash);
      if (!res.ok) toast.error(res.error);
      else {
        close();
        const how =
          method === "split" && cash !== undefined
            ? `split: ${moneyCents(cash)} cash + ${moneyCents(total - cash)} account`
            : method === "cash" ? "cash" : "account";
        toast.success(next ? `Marked as paid (${how}) · added to Expenses (Salaries)` : "Marked as not paid · removed from Expenses");
      }
    });
  // Unmarking is one click; marking asks how it was paid
  const onClick = () => (paid ? save(false) : setAsking(true));
  const icon = paid ? (
    changed ? (
      <CircleAlert className="h-4 w-4 text-amber-600" />
    ) : paid.method === "cash" ? (
      <Banknote className="h-4 w-4 text-emerald-600" />
    ) : paid.method === "split" ? (
      <Coins className="h-4 w-4 text-emerald-600" />
    ) : (
      <CircleCheck className="h-4 w-4 text-emerald-600" />
    )
  ) : (
    <Circle className="h-4 w-4 text-zinc-300 hover:text-zinc-500" />
  );
  const button = (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      aria-label={paid ? "Paid: click to mark as not paid" : "Mark as paid"}
      className={cn("inline-flex align-middle", pending && "opacity-40")}
    >
      {icon}
    </button>
  );
  if (!paid)
    return (
      <>
        {button}
        <Dialog open={asking} onOpenChange={(open) => !open && !pending && close()}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Mark as paid</DialogTitle>
              <DialogDescription>
                {name} · {weekLabel} · {money(pay ?? 0)}
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-zinc-600">How was it paid?</p>
            <div className="grid grid-cols-3 gap-2">
              <Button variant="outline" className="h-16 flex-col gap-1" disabled={pending} onClick={() => save(true, "account")}>
                <Landmark className="h-5 w-5" />
                Account
              </Button>
              <Button variant="outline" className="h-16 flex-col gap-1" disabled={pending} onClick={() => save(true, "cash")}>
                <Banknote className="h-5 w-5" />
                Cash
              </Button>
              <Button
                variant="outline"
                className={cn("h-16 flex-col gap-1", splitting && "border-zinc-900 bg-zinc-50")}
                disabled={pending}
                aria-pressed={splitting}
                onClick={() => setSplitting((v) => !v)}
              >
                <Coins className="h-5 w-5" />
                Split
              </Button>
            </div>
            {splitting && (
              <form
                className="space-y-3 rounded-md border border-zinc-200 p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (splitOk) save(true, "split", cashValue);
                }}
              >
                <label className="block space-y-1 text-sm">
                  <span className="font-medium text-zinc-700">Cash part</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    autoFocus
                    value={cashText}
                    onChange={(e) => setCashText(e.target.value)}
                    placeholder="0"
                    className="h-10 w-full rounded-md border border-zinc-300 px-3 text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-zinc-400"
                  />
                </label>
                <p className="text-sm text-zinc-600">
                  From the account:{" "}
                  <span className="font-semibold tabular-nums text-zinc-900">
                    {splitOk ? moneyCents(total - cashValue) : "–"}
                  </span>
                </p>
                {cashText.trim() !== "" && !splitOk && (
                  <p className="text-sm text-rose-600">Enter more than $0 and less than {moneyCents(total)}.</p>
                )}
                <Button type="submit" className="w-full" disabled={pending || !splitOk}>
                  Save split
                </Button>
              </form>
            )}
          </DialogContent>
        </Dialog>
      </>
    );
  const how = paidHow(paid);
  return (
    <Tip
      content={
        changed
          ? `Paid ${moneyCents(paid.amount)} ${how} on ${fmtDay(paid.paidAt)}, but the pay is now ${moneyCents(pay ?? 0)}. Click to unmark, then mark again to save the new amount.`
          : `Paid ${paid.method === "split" ? moneyCents(paid.amount) : money(paid.amount)} ${paid.method === "split" ? `on ${fmtDay(paid.paidAt)}: ${how}` : `${how} on ${fmtDay(paid.paidAt)}`}. Click to mark as not paid.`
      }
    >
      {button}
    </Tip>
  );
}

export function PayrollTable({
  weeks,
  people,
  exportFrom,
  exportTo,
}: {
  weeks: PayrollWeek[];
  people: PayrollPerson[];
  exportFrom: string;
  exportTo: string;
}) {
  const [exportFor, setExportFor] = useState<{ id: string; name: string } | null>(null);
  type Rates = { dailyBase: number | null; commissionPct: number | null; accommodation: number | null };
  // Saved rates are locked; a row becomes editable only after its edit button is clicked, and saves on the tick.
  const [rates, setRates] = useState<Record<string, Rates>>(() =>
    Object.fromEntries(
      people.map((p) => [p.id, { dailyBase: p.dailyBase, commissionPct: p.commissionPct, accommodation: p.accommodation }])
    )
  );
  const [drafts, setDrafts] = useState<Record<string, Rates>>({});
  const [saving, startSave] = useTransition();

  // Only one row is edited at a time; opening another row cancels the first
  const startEdit = (id: string) => setDrafts({ [id]: rates[id] });
  const cancelEdit = () => setDrafts({});

  // Cancel the edit on Esc, or on a click/tap anywhere outside the row being edited.
  // (Not on blur: Safari doesn't focus a tapped button, so blur would cancel before the tick saves.)
  const editingId = Object.keys(drafts)[0];
  useEffect(() => {
    if (!editingId) return;
    const onPointer = (e: PointerEvent) => {
      const row = (e.target as Element | null)?.closest?.("[data-payroll-row]");
      if (row?.getAttribute("data-payroll-row") !== editingId) cancelEdit();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cancelEdit();
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [editingId]);
  const changeDraft = (id: string, field: keyof Rates, raw: string) =>
    setDrafts((d) => ({ ...d, [id]: { ...d[id], [field]: raw === "" ? null : Number(raw) } }));
  const save = (id: string) => {
    const next = drafts[id];
    if (!accomOk(next.accommodation)) {
      toast.error(`Accommodation must be from $${ACCOMMODATION_MIN} to $${ACCOMMODATION_MAX}, or empty for none`);
      return;
    }
    startSave(async () => {
      const res = await updateRates(id, next.dailyBase, next.commissionPct, next.accommodation);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setRates((r) => ({ ...r, [id]: next }));
      setDrafts((d) => {
        const rest = { ...d };
        delete rest[id];
        return rest;
      });
      toast.success("Rates saved");
    });
  };

  // While editing, pay previews the draft rates
  const ratesOf = (id: string) => drafts[id] ?? rates[id];
  const extrasOf = (p: PayrollPerson, week: string) => (p.extras[week] ?? []).reduce((t, x) => t + x.amount, 0);
  // Earned pay plus extra payments. A week with extras but no days worked pays just the extras.
  // A paid week shows what was paid, even if the rules or rates have changed since
  const payOf = (p: PayrollPerson, week: string) => {
    if (p.paid[week]) return p.paid[week].amount;
    const extra = extrasOf(p, week);
    if (!p.work[week]) return extra !== 0 ? extra : null;
    const earned = weeklyPay(p.work[week], ratesOf(p.id).dailyBase, ratesOf(p.id).commissionPct, ratesOf(p.id).accommodation);
    return earned === null ? null : earned + extra;
  };
  const [extrasFor, setExtrasFor] = useState<{ personId: string; week: string } | null>(null);
  const extrasPerson = extrasFor && people.find((p) => p.id === extrasFor.personId);
  const extrasWeek = extrasFor && weeks.find((w) => w.key === extrasFor.week);

  const totals = weeks.map((w) => ({
    days: people.reduce((t, p) => t + (p.work[w.key]?.days ?? 0), 0),
    sales: people.reduce((t, p) => t + (p.work[w.key]?.sales ?? 0), 0),
    extras: people.reduce((t, p) => t + extrasOf(p, w.key), 0),
    pay: people.reduce((t, p) => t + (payOf(p, w.key) ?? 0), 0),
    payable: people.filter((p) => (payOf(p, w.key) ?? 0) > 0).length,
    paidCount: people.filter((p) => (payOf(p, w.key) ?? 0) > 0 && p.paid[w.key]).length,
  }));
  const seasonOf = (p: PayrollPerson) => ({
    days: weeks.reduce((t, w) => t + (p.work[w.key]?.days ?? 0), 0),
    sales: weeks.reduce((t, w) => t + (p.work[w.key]?.sales ?? 0), 0),
    extras: weeks.reduce((t, w) => t + extrasOf(p, w.key), 0),
    pay: weeks.reduce((t, w) => t + (payOf(p, w.key) ?? 0), 0),
  });
  const grand = totals.reduce(
    (g, t) => ({ days: g.days + t.days, sales: g.sales + t.sales, extras: g.extras + t.extras, pay: g.pay + t.pay }),
    { days: 0, sales: 0, extras: 0, pay: 0 }
  );

  const head = "px-3 py-2 text-xs font-medium uppercase tracking-wide text-zinc-500 whitespace-nowrap";
  const dash = <span className="text-zinc-300">—</span>;

  return (
    <div className="overflow-x-auto">
      <table className="min-w-max border-collapse text-sm">
        <thead>
          <tr className="border-b border-zinc-200">
            <th rowSpan={2} className={cn(head, titleBand, "sticky left-0 z-10 px-2 shadow-[1px_0_0_0_#a1a1aa] text-center")}>
              Name
            </th>
            <th rowSpan={2} className={cn(head, titleBand, "px-2 text-center")} title="Daily base · commission · weekly accommodation">
              Rates
            </th>
            {weeks.map((w) => (
              <th
                key={w.key}
                colSpan={5}
                className={cn(head, "border-l border-zinc-400 text-center font-semibold", w.current ? "bg-slate-500 text-white" : titleBand)}
              >
                {w.label}
                {w.current && <span className="ml-1 normal-case tracking-normal text-slate-100">(this week)</span>}
              </th>
            ))}
            <th colSpan={4} className={cn(head, "border-l border-zinc-400 bg-violet-700 text-center font-semibold text-white")}>
              Season total
            </th>
          </tr>
          <tr className="border-b border-zinc-200">
            {weeks.map((w) => (
              <SubHeads key={w.key} withPaid />
            ))}
            <SubHeads />
          </tr>
        </thead>
        <tbody>
          {people.map((p) => {
            const season = seasonOf(p);
            const editing = p.id in drafts;
            return (
              <tr key={p.id} data-payroll-row={p.id} className="border-b border-zinc-100 hover:bg-zinc-50">
                <td className="sticky left-0 z-10 shadow-[1px_0_0_0_#e4e4e7] bg-white px-2 py-2 font-medium whitespace-nowrap">
                  <div className="flex items-center justify-between gap-1">
                    {p.name}
                    <button
                      type="button"
                      onClick={() => setExportFor({ id: p.id, name: p.name })}
                      aria-label={`Export payroll for ${p.name}`}
                      title="Export to Excel"
                      className={cn(iconButton, "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700")}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
                <td className="px-2 py-2 whitespace-nowrap">
                  <div className="flex items-center gap-1">
                    {editing ? (
                      <>
                        <select
                          aria-label={`Daily base for ${p.name}`}
                          className={select}
                          value={ratesOf(p.id).dailyBase ?? ""}
                          onChange={(e) => changeDraft(p.id, "dailyBase", e.target.value)}
                        >
                          <option value="">—</option>
                          {DAILY_BASE_OPTIONS.map((v) => (
                            <option key={v} value={v}>
                              ${v}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`Commission for ${p.name}`}
                          className={select}
                          value={ratesOf(p.id).commissionPct ?? ""}
                          onChange={(e) => changeDraft(p.id, "commissionPct", e.target.value)}
                        >
                          <option value="">—</option>
                          {COMMISSION_OPTIONS.map((v) => (
                            <option key={v} value={v}>
                              {v}%
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={ACCOMMODATION_MIN}
                          max={ACCOMMODATION_MAX}
                          step={1}
                          placeholder="Accom."
                          aria-label={`Weekly accommodation for ${p.name} ($${ACCOMMODATION_MIN}–$${ACCOMMODATION_MAX})`}
                          title={`Weekly accommodation, $${ACCOMMODATION_MIN}–$${ACCOMMODATION_MAX}. Leave empty for none.`}
                          className={cn(
                            select,
                            "w-[72px]",
                            !accomOk(ratesOf(p.id).accommodation) && "border-rose-500 focus:ring-rose-300"
                          )}
                          value={ratesOf(p.id).accommodation ?? ""}
                          onChange={(e) => changeDraft(p.id, "accommodation", e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && save(p.id)}
                        />
                      </>
                    ) : (
                      <>
                        {rates[p.id].dailyBase === null ? dash : <span className={ratePill}>${rates[p.id].dailyBase}</span>}
                        {rates[p.id].commissionPct === null ? (
                          dash
                        ) : (
                          <span className={ratePill}>{rates[p.id].commissionPct}%</span>
                        )}
                        {rates[p.id].accommodation !== null && (
                          <span
                            className={accomPill}
                            title={`Accommodation: $${rates[p.id].accommodation} a week (6 nights); a short week takes off (days worked + 1)/6`}
                          >
                            <House className="h-3 w-3" />−${rates[p.id].accommodation}
                          </span>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => (editing ? save(p.id) : startEdit(p.id))}
                      disabled={editing && saving}
                      aria-label={editing ? `Save rates for ${p.name}` : `Edit rates for ${p.name}`}
                      className={cn(
                        iconButton,
                        editing
                          ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                      )}
                    >
                      {editing ? <Check className="h-4 w-4" /> : <Pencil className="h-3.5 w-3.5" />}
                    </button>
                    {editing && (
                      <button
                        type="button"
                        onClick={cancelEdit}
                        aria-label={`Cancel editing rates for ${p.name}`}
                        className={cn(iconButton, "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700")}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </td>
                {weeks.map((w) => {
                  const work = p.work[w.key];
                  const pay = payOf(p, w.key);
                  const extra = extrasOf(p, w.key);
                  const hasExtras = (p.extras[w.key]?.length ?? 0) > 0;
                  return (
                    <WeekCells key={w.key}>
                      <td className={cn(daysCell, weekEdge, COL.days.cell)}>{work ? work.days : dash}</td>
                      <td className={cn(cell, COL.sales.cell)}>{work ? money(work.sales) : dash}</td>
                      <td className={cn("px-1 py-2 text-center whitespace-nowrap", COL.extras.cell)}>
                        {hasExtras ? (
                          <button
                            type="button"
                            onClick={() => setExtrasFor({ personId: p.id, week: w.key })}
                            aria-label={`Extra payments and deductions for ${p.name}, ${w.label}`}
                            className={cn(
                              "rounded px-1.5 py-0.5 text-xs font-medium tabular-nums",
                              extra < 0 ? "bg-rose-100 text-rose-700 hover:bg-rose-200" : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            )}
                          >
                            {signedMoney(extra)}
                          </button>
                        ) : w.future ? null : p.paid[w.key] ? (
                          <Tip content="This week is paid. Unmark it to add an extra payment or deduction.">
                            <span className="inline-flex p-1 text-zinc-200">
                              <Plus className="h-3.5 w-3.5" />
                            </span>
                          </Tip>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setExtrasFor({ personId: p.id, week: w.key })}
                            aria-label={`Add extra payment or deduction for ${p.name}, ${w.label}`}
                            className="rounded p-1 text-zinc-300 hover:bg-white hover:text-zinc-600"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                      <td className={cn(cell, COL.total.cell, "font-medium", pay !== null && pay < 0 ? "text-rose-600" : "text-emerald-700")}>
                        {pay === null ? (
                          dash
                        ) : work || hasExtras ? (
                          <Tip content={p.paid[w.key] ? `Paid ${money(p.paid[w.key].amount)}, worked out with the rates and rules when it was marked paid` : payBreakdown(work, ratesOf(p.id), p.extras[w.key] ?? [])}>
                            <span className="cursor-help underline decoration-amber-500 decoration-dotted underline-offset-4">
                              {money(pay)}
                            </span>
                          </Tip>
                        ) : (
                          money(pay)
                        )}
                      </td>
                      <td className={cn("px-2 py-2 text-center", p.paid[w.key] ? "bg-emerald-100" : COL.paid.cell)}>
                        {!w.future && <PaidButton personId={p.id} name={p.name} week={w.key} weekLabel={w.label} pay={pay} paid={p.paid[w.key]} />}
                      </td>
                    </WeekCells>
                  );
                })}
                <td className={cn(daysCell, weekEdge, COL.days.cell)}>{season.days || dash}</td>
                <td className={cn(cell, COL.sales.cell)}>{season.sales ? money(season.sales) : dash}</td>
                <td className={cn(cell, COL.extras.cell, tone(season.extras))}>{season.extras ? signedMoney(season.extras) : dash}</td>
                <td className={cn(cell, COL.total.cell, "font-semibold", tone(season.pay))}>{season.pay ? money(season.pay) : dash}</td>
              </tr>
            );
          })}
          <tr className="border-t-2 border-zinc-300 bg-zinc-100 font-semibold">
            <td className="sticky left-0 z-10 shadow-[1px_0_0_0_#e4e4e7] bg-zinc-100 px-2 py-2">Total</td>
            <td />
            {totals.map((t, i) => (
              <WeekCells key={weeks[i].key}>
                <td className={cn(daysCell, weekEdge)}>{t.days || dash}</td>
                <td className={cell}>{t.sales ? money(t.sales) : dash}</td>
                <td className={cn(cell, tone(t.extras))}>{t.extras ? signedMoney(t.extras) : dash}</td>
                <td className={cn(cell, tone(t.pay))}>{t.pay ? money(t.pay) : dash}</td>
                <td
                  className={cn(
                    "px-2 py-2 text-center text-xs font-medium whitespace-nowrap",
                    t.payable && t.paidCount === t.payable ? "bg-emerald-100 text-emerald-700" : "text-zinc-500"
                  )}
                >
                  {t.payable ? `${t.paidCount} of ${t.payable}` : dash}
                </td>
              </WeekCells>
            ))}
            <td className={cn(daysCell, weekEdge)}>{grand.days || dash}</td>
            <td className={cell}>{grand.sales ? money(grand.sales) : dash}</td>
            <td className={cn(cell, tone(grand.extras))}>{grand.extras ? signedMoney(grand.extras) : dash}</td>
            <td className={cn(cell, tone(grand.pay))}>{grand.pay ? money(grand.pay) : dash}</td>
          </tr>
        </tbody>
      </table>
      <ExtrasDialog
        target={
          extrasPerson && extrasWeek
            ? { personId: extrasPerson.id, name: extrasPerson.name, week: extrasWeek.key, weekLabel: extrasWeek.label }
            : null
        }
        extras={(extrasPerson && extrasWeek && extrasPerson.extras[extrasWeek.key]) || []}
        paid={!!(extrasPerson && extrasWeek && extrasPerson.paid[extrasWeek.key])}
        onClose={() => setExtrasFor(null)}
      />
      <ExportDialog person={exportFor} defaultFrom={exportFrom} defaultTo={exportTo} onClose={() => setExportFor(null)} />
    </div>
  );
}

// Tooltip text: commission days, base days, accommodation and extra payments
// Green for money owed to the person, red once it goes below $0
const tone = (n: number) => (n < 0 ? "text-rose-600" : "text-emerald-700");

function payBreakdown(
  work: WeekWork | undefined,
  r: { dailyBase: number | null; commissionPct: number | null; accommodation: number | null },
  extras: PayrollExtra[]
) {
  const lines: string[] = [];
  const parts = work && weeklyPayParts(work, r.dailyBase, r.commissionPct);
  if (work && parts) {
    const plural = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
    if (parts.commissionDays > 0)
      lines.push(
        `${plural(parts.commissionDays)} on commission: ${r.commissionPct}% × ${money(parts.commissionSales)} = ${money(parts.commission)}`
      );
    if (parts.baseDays > 0)
      lines.push(
        `${plural(parts.baseDays)} where commission was under the base, base: ${parts.baseDays} × ${money(r.dailyBase)} = ${money(parts.base)}`
      );
    if (r.accommodation) {
      const nights = accommodationNights(work.days);
      lines.push(
        nights < ACCOMMODATION_FULL_NIGHTS
          ? `Accommodation: ${money(r.accommodation)} × ${nights}/6 nights = −${money(accommodationFor(work.days, r.accommodation))}`
          : `Accommodation: −${money(r.accommodation)}`
      );
    }
  }
  for (const x of extras) lines.push(`${x.reason}: ${signedMoney(x.amount)}`);
  return lines.join(" · ");
}

function SubHeads({ withPaid = false }: { withPaid?: boolean }) {
  const sub = "px-2 py-1.5 text-center text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap";
  return (
    <>
      <th className={cn(sub, weekEdge, COL.days.head, "px-1")}>Days</th>
      <th className={cn(sub, COL.sales.head)}>Sales</th>
      <th className={cn(sub, COL.extras.head)}>Extras</th>
      <th className={cn(sub, COL.total.head)}>Total</th>
      {withPaid && <th className={cn(sub, COL.paid.head)}>Paid</th>}
    </>
  );
}

function WeekCells({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
