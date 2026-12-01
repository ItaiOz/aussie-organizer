"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, CircleAlert, CircleCheck, RotateCcw, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LowWeek } from "@/lib/metrics";
import { dismissMissingWeek, restoreMissingWeek } from "./attendance-actions";

const DAY = 24 * 60 * 60 * 1000;
const fmt = (d: Date) => d.toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });
const weekLabel = (iso: string) => {
  const mon = new Date(iso);
  return `${fmt(mon)} – ${fmt(new Date(mon.getTime() + 6 * DAY))}`;
};
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export type MissingWeek = LowWeek & { wasDismissedAt: number | null };
export type DismissedWeek = {
  id: string;
  name: string;
  weekStart: string;
  daysMissing: number;
  reason: string | null;
  dismissedAt: string;
};

// One alert chip: a week with missing entries, with a ✕ to dismiss it (optional reason).
function WeekChip({ personId, personName, week }: { personId: string; personName: string; week: MissingWeek }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const label = week.current ? "This week" : weekLabel(week.weekStart);
  const dismiss = () =>
    start(async () => {
      const res = await dismissMissingWeek(personId, week.weekStart, week.off, reason);
      if (!res.ok) toast.error(res.error);
      else toast.success(`Dismissed: ${personName}, ${label}`);
    });

  if (open)
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs">
        <span className="font-medium text-zinc-700">{label}</span>
        <input
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") dismiss();
            if (e.key === "Escape") setOpen(false);
          }}
          maxLength={200}
          placeholder="Reason (optional)"
          aria-label={`Reason for dismissing ${personName}, ${label}`}
          className="h-7 w-28 rounded border border-zinc-300 px-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-400 sm:w-40"
        />
        <button
          type="button"
          onClick={dismiss}
          disabled={pending}
          aria-label="Dismiss this alert"
          className={cn("rounded p-1 text-emerald-700 hover:bg-emerald-50", pending && "opacity-40")}
        >
          <Check className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Cancel"
          className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </span>
    );

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-red-200 bg-red-50 py-1 pl-2 pr-1 text-xs font-medium text-red-700">
      {label}
      <span className="font-normal opacity-80">
        · {days(week.off)} with no entry{week.current ? " so far" : ""}
        {week.wasDismissedAt !== null && ` (was ${week.wasDismissedAt} when dismissed)`}
      </span>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Dismiss ${personName}, ${label}`}
        title="Dismiss"
        className="rounded p-0.5 text-red-400 hover:bg-red-100 hover:text-red-700"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}

function RestoreButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await restoreMissingWeek(id);
          if (!res.ok) toast.error(res.error);
          else toast.success("Alert restored");
        })
      }
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
        pending && "opacity-40"
      )}
    >
      <RotateCcw className="h-3 w-3" /> Restore
    </button>
  );
}

// Salespeople with missing entries: more than one open day in a Monday–Sunday week with no sales entry.
export function LowAttendance({
  people,
  dismissed,
}: {
  people: { id: string; name: string; weeks: MissingWeek[] }[];
  dismissed: DismissedWeek[];
}) {
  const [showDismissed, setShowDismissed] = useState(false);
  const ok = people.length === 0;
  const Icon = ok ? CircleCheck : CircleAlert;
  return (
    <Card className="relative mb-6 overflow-hidden">
      <div className={cn("absolute inset-x-0 top-0 h-1", ok ? "bg-emerald-500" : "bg-red-500")} />
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-md p-1.5", ok ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600")}>
            <Icon className="h-4 w-4" />
          </span>
          <h2 className="text-sm font-semibold text-zinc-900">Missing salesperson entries</h2>
          <span
            className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}
          >
            {ok
              ? "No missing entries"
              : `${people.length} ${people.length === 1 ? "person" : "people"} with missing entries`}
          </span>
        </div>

        {!ok && (
          <ul className="space-y-2">
            {people.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
                <span className="w-full shrink-0 text-sm font-medium text-zinc-900 sm:w-40 sm:pt-1">{p.name}</span>
                <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                  {p.weeks.map((w) => (
                    <WeekChip key={w.weekStart} personId={p.id} personName={p.name} week={w} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}

        {dismissed.length > 0 && (
          <div className="border-t border-zinc-100 pt-2">
            <button
              type="button"
              onClick={() => setShowDismissed((v) => !v)}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-800"
            >
              {showDismissed ? "Hide dismissed" : `Show dismissed (${dismissed.length})`}
            </button>
            {showDismissed && (
              <ul className="mt-2 space-y-1.5">
                {dismissed.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-600">
                    <span className="font-medium text-zinc-800">{d.name}</span>
                    <span>
                      {weekLabel(d.weekStart)} · {days(d.daysMissing)} with no entry
                    </span>
                    {d.reason && <span className="text-zinc-500">· “{d.reason}”</span>}
                    <span className="text-zinc-400">· dismissed {fmt(new Date(d.dismissedAt))}</span>
                    <RestoreButton id={d.id} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
