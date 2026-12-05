"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

// Address format: ?paidBy=Cash (kept as a list so the export link can share the code)
export const joinFilter = (values: string[]) => values.join(",");

function SingleSelect({
  label,
  options,
  selected,
  onChange,
  dot,
  alignEnd = false,
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  dot?: Record<string, string>;
  // Phones: open the menu leftwards so the right-hand dropdown stays on screen
  alignEnd?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Close on a tap outside or Esc
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  // One choice: picking it again goes back to All
  const choose = (next: string[]) => {
    onChange(next);
    setOpen(false);
  };
  const summary = selected[0] ?? "All";
  return (
    <div ref={ref} className="relative flex items-center gap-1.5">
      <span className="text-xs font-medium text-zinc-500">{label}</span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Filter by ${label.toLowerCase()}: ${summary}`}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "inline-flex h-8 max-w-[220px] items-center gap-1 rounded-md border bg-white pl-2.5 pr-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-400",
          selected.length ? "border-zinc-900 font-medium" : "border-zinc-300"
        )}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />
      </button>
      {open && (
        <div
          role="listbox"
          className={cn("absolute top-full z-30 mt-1 max-h-80 w-60 overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 shadow-lg", alignEnd ? "right-0 sm:left-0 sm:right-auto" : "left-0")}
        >
          <button
            type="button"
            role="option"
            aria-selected={selected.length === 0}
            onClick={() => choose([])}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-zinc-50"
          >
            <Check className={cn("h-4 w-4 shrink-0", selected.length === 0 ? "text-zinc-900" : "invisible")} />
            All
          </button>
          <div className="my-1 border-t border-zinc-100" />
          {options.map((o) => {
            const on = selected.includes(o);
            return (
              <button
                key={o}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => choose(on ? [] : [o])}
                className={cn("flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-zinc-50", on && "font-medium")}
              >
                <Check className={cn("h-4 w-4 shrink-0", on ? "text-zinc-900" : "invisible")} />
                {dot && <span className={cn("h-2 w-2 shrink-0 rounded-full", dot[o] ?? "bg-zinc-400")} />}
                <span className="truncate">{o}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Paid by / Category filters, one choice each. Each change updates the address, which filters the table on the
// server and makes the Export button download the same rows.
export function ExpenseFilters({
  payers,
  categories,
  paidBy,
  category,
  payerDot,
}: {
  payers: string[];
  categories: string[];
  paidBy: string[];
  category: string[];
  payerDot?: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (nextPaidBy: string[], nextCategory: string[]) => {
    const q = new URLSearchParams();
    if (nextPaidBy.length) q.set("paidBy", joinFilter(nextPaidBy));
    if (nextCategory.length) q.set("category", joinFilter(nextCategory));
    const qs = q.toString();
    start(() => router.push(qs ? `/expenses?${qs}` : "/expenses", { scroll: false }));
  };
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", pending && "opacity-60")}>
      <SingleSelect label="Paid by" options={payers} selected={paidBy} dot={payerDot} onChange={(v) => go(v, category)} />
      <SingleSelect label="Category" alignEnd options={categories} selected={category} onChange={(v) => go(paidBy, v)} />
    </div>
  );
}
