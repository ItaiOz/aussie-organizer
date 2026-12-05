"use client";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { money } from "@/lib/format";
import type { GridEntry } from "@/components/entry-details";

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const netOf = (e: GridEntry) => e.cash + e.card - e.refund;
const sum = (xs: GridEntry[], f: (e: GridEntry) => number) => xs.reduce((t, e) => t + f(e), 0);
const expensesOf = (e: GridEntry) => e.expenses.reduce((t, x) => t + x.amount, 0);

// One centre, one row per daily report this season (newest first), with totals.
export function CentreDays({
  centres,
  entries,
}: {
  centres: { id: string; name: string }[];
  entries: GridEntry[];
}) {
  const [centreId, setCentreId] = useState(centres[0]?.id ?? "");
  const days = entries.filter((e) => e.centerId === centreId).sort((a, b) => b.date.localeCompare(a.date));
  const net = sum(days, netOf);
  // Active period: the chosen centre's first to last report
  const dayMonth = (iso: string) =>
    new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });
  const active = days.length ? `${dayMonth(days[days.length - 1].date)} – ${dayMonth(days[0].date)}` : "no reports";

  return (
    <Card className="mb-6">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>
            Day by day <span className="font-normal text-zinc-500">· {active}</span>
          </CardTitle>
          <Select value={centreId} onValueChange={setCentreId}>
            <SelectTrigger className="h-8 w-full sm:w-56" aria-label="Centre">
              <SelectValue placeholder="Choose a centre" />
            </SelectTrigger>
            <SelectContent>
              {centres.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="text-xs text-zinc-500">
          Every daily report for the chosen centre this season, newest first. Net = cash + credit − refunds.
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="whitespace-nowrap">Date</TableHead>
              <TableHead className="text-right">Net</TableHead>
              <TableHead className="text-right">Cash</TableHead>
              <TableHead className="text-right">Credit</TableHead>
              <TableHead className="text-right">Refunds</TableHead>
              <TableHead>Salespeople</TableHead>
              <TableHead className="text-right">Expenses</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {days.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-zinc-500">
                  No reports for this centre this season.
                </TableCell>
              </TableRow>
            )}
            {days.map((e) => (
              <TableRow key={e.date}>
                <TableCell className="whitespace-nowrap font-medium">{fmtDay(e.date)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{money(netOf(e))}</TableCell>
                <TableCell className="text-right tabular-nums">{money(e.cash)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(e.card)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {e.refund ? `−${money(e.refund)}` : <span className="text-zinc-300">—</span>}
                </TableCell>
                <TableCell className="min-w-[10rem] text-sm">
                  {e.sellers.length ? (
                    e.sellers.map((s) => (
                      <div key={s.name} className="whitespace-nowrap">
                        {s.name} <span className="text-zinc-500">{money(s.amount)}</span>
                      </div>
                    ))
                  ) : (
                    <span className="text-zinc-300">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {e.expenses.length ? (
                    <span title={e.expenses.map((x) => `${x.title} ${money(x.amount)}`).join("\n")}>{money(expensesOf(e))}</span>
                  ) : (
                    <span className="text-zinc-300">—</span>
                  )}
                </TableCell>
                <TableCell className="min-w-[16rem] max-w-sm text-sm text-zinc-600">
                  {e.notes || <span className="text-zinc-300">—</span>}
                </TableCell>
              </TableRow>
            ))}
            {days.length > 0 && (
              <TableRow className="border-t-2 border-zinc-300 bg-zinc-50 font-semibold">
                <TableCell className="whitespace-nowrap">
                  {days.length} day{days.length === 1 ? "" : "s"}
                  <div className="text-xs font-normal text-zinc-500">avg {money(net / days.length)} / day</div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{money(net)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(sum(days, (e) => e.cash))}</TableCell>
                <TableCell className="text-right tabular-nums">{money(sum(days, (e) => e.card))}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {sum(days, (e) => e.refund) ? `−${money(sum(days, (e) => e.refund))}` : "—"}
                </TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums">{money(sum(days, expensesOf))}</TableCell>
                <TableCell />
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
