"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { money } from "@/lib/format";
import { addExtra, removeExtra } from "./actions";

export type PayrollExtra = { id: string; amount: number; reason: string };

// Add or remove extra payments (bonus, refund, ...) for one person's week
export function ExtrasDialog({
  target,
  extras,
  paid,
  onClose,
}: {
  target: {
    personId: string;
    name: string;
    week: string;
    weekLabel: string;
  } | null;
  extras: PayrollExtra[];
  paid: boolean;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const [removing, setRemoving] = useState<string | null>(null);
  const total = extras.reduce((t, e) => t + e.amount, 0);

  const close = () => {
    setAmount("");
    setReason("");
    onClose();
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    const value = Number(amount);
    if (!(value > 0)) return toast.error("Enter an amount above $0");
    if (!reason.trim()) return toast.error("Add a reason");
    start(async () => {
      const res = await addExtra(target.personId, target.week, value, reason);
      if (!res.ok) return void toast.error(res.error);
      setAmount("");
      setReason("");
      toast.success(`Added ${money(value)} for ${target.name}`);
    });
  };

  const remove = (id: string) => {
    setRemoving(id);
    start(async () => {
      const res = await removeExtra(id);
      setRemoving(null);
      if (!res.ok) toast.error(res.error);
      else toast.success("Payment removed");
    });
  };

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Extra payments</DialogTitle>
          <DialogDescription>
            {target?.name} · {target?.weekLabel}
          </DialogDescription>
        </DialogHeader>

        {extras.length > 0 && (
          <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
            {extras.map((x) => (
              <li
                key={x.id}
                className="flex items-center gap-2 px-3 py-2 text-sm"
              >
                <span className="w-16 shrink-0 font-medium tabular-nums text-emerald-700">
                  +{money(x.amount)}
                </span>
                <span className="min-w-0 flex-1 break-words text-zinc-700">
                  {x.reason}
                </span>
                {!paid && (
                  <button
                    type="button"
                    onClick={() => remove(x.id)}
                    disabled={pending}
                    aria-label={`Remove ${money(x.amount)} ${x.reason}`}
                    className="rounded-md p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                  >
                    <Trash2
                      className={
                        removing === x.id ? "h-4 w-4 animate-pulse" : "h-4 w-4"
                      }
                    />
                  </button>
                )}
              </li>
            ))}
            <li className="flex items-center justify-between bg-zinc-50 px-3 py-2 text-sm font-semibold">
              <span>Total extras</span>
              <span className="tabular-nums text-emerald-700">
                +{money(total)}
              </span>
            </li>
          </ul>
        )}

        {!paid && (
          <form onSubmit={add} className="grid gap-3">
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <div className="grid gap-1">
                <Label htmlFor="extra-amount">Amount ($)</Label>
                <Input
                  id="extra-amount"
                  type="number"
                  inputMode="decimal"
                  min={0.01}
                  step="any"
                  placeholder="100"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="extra-reason">Reason</Label>
                <Input
                  id="extra-reason"
                  maxLength={200}
                  placeholder="e.g. Bonus – best week"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </div>
            <Button type="submit" disabled={pending}>
              Add payment
            </Button>
          </form>
        )}

        {paid && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            This week is paid, so its payments can&apos;t be changed. To change
            them, unmark the week first.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
