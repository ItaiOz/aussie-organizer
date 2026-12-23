"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { money } from "@/lib/format";
import { createCenter, updateCenter, deleteCenter, saveBooking, deleteBooking } from "./actions";

export const REGIONS = ["Queensland", "New South Wales", "South Australia"] as const;
export type Region = (typeof REGIONS)[number];

// One booking of a centre; dates are yyyy-MM-dd
export type BookingRow = { id: string; from: string; to: string; total: number | null; paid: number; payments: number };

export type CenterInitial = {
  id: string;
  name: string;
  status: string;
  region: string | null;
  contactName: string | null;
  notes: string | null;
  bookings: BookingRow[];
};

const dateLabel = (s: string) =>
  new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function CenterDialog({
  open,
  onOpenChange,
  initial,
  defaultStatus = "need_to_contact",
  startAddingBooking = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial?: CenterInitial | null;
  defaultStatus?: string;
  startAddingBooking?: boolean;
}) {
  const editing = !!initial;
  const [status, setStatus] = useState(initial?.status ?? defaultStatus);
  const [region, setRegion] = useState<string>(
    initial?.region && (REGIONS as readonly string[]).includes(initial.region) ? initial.region : ""
  );
  const [pending, startTransition] = useTransition();
  const [deleting, startDelete] = useTransition();

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) setStatus(initial?.status ?? defaultStatus);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit center" : "New shopping center"}</DialogTitle>
        </DialogHeader>
        <form
          key={initial?.id ?? "new"}
          action={(fd) =>
            startTransition(async () => {
              fd.set("status", status);
              fd.set("region", region);
              const res = editing ? await updateCenter(initial!.id, fd) : await createCenter(fd);
              if (res.ok) {
                toast.success(editing ? "Saved" : "Center added");
                onOpenChange(false);
              } else {
                toast.error(res.error ?? "Failed");
              }
            })
          }
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" required autoFocus={!startAddingBooking} defaultValue={initial?.name ?? ""} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Region</Label>
              <Select value={region} onValueChange={setRegion}>
                <SelectTrigger>
                  <SelectValue placeholder="Select region" />
                </SelectTrigger>
                <SelectContent>
                  {REGIONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="contactName">Contact name</Label>
              <Input id="contactName" name="contactName" placeholder="Leasing manager" defaultValue={initial?.contactName ?? ""} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="need_to_contact">Need to contact</SelectItem>
                <SelectItem value="contacted">Contacted</SelectItem>
                <SelectItem value="booked">Booked</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-zinc-500">Which season it&apos;s booked in comes from its bookings.</p>
          </div>
          {!editing && (
            <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
              <Label>First booking (optional)</Label>
              <BookingFields />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="notes">Notes</Label>
            <Input id="notes" name="notes" placeholder="e.g. visit during weekday lunch" defaultValue={initial?.notes ?? ""} />
          </div>
          <DialogFooter className="!justify-between">
            <div>
              {editing && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  disabled={deleting}
                  onClick={() => {
                    if (!confirm(`Delete "${initial!.name}"? Any sales recorded at this center will also be deleted, and its bookings too. This can't be undone.`)) return;
                    startDelete(async () => {
                      try {
                        await deleteCenter(initial!.id);
                        toast.success("Deleted");
                        onOpenChange(false);
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Failed to delete");
                      }
                    });
                  }}
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <DialogClose asChild>
                <Button type="button" variant="ghost">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={pending || deleting}>
                {pending ? "Saving…" : editing ? "Save changes" : "Save"}
              </Button>
            </div>
          </DialogFooter>
        </form>
        {editing && <Bookings key={initial!.id} centerId={initial!.id} bookings={initial!.bookings} startAdding={startAddingBooking} />}
      </DialogContent>
    </Dialog>
  );
}

// First day, last day, total. Inside the main form when creating a centre (named inputs);
// controlled when editing a booking.
function BookingFields({
  value,
  onChange,
}: {
  value?: { from: string; to: string; total: string };
  onChange?: (v: { from: string; to: string; total: string }) => void;
}) {
  const bind = (k: "from" | "to" | "total") =>
    value && onChange ? { value: value[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value }) } : {};
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div className="space-y-1">
        <Label htmlFor="bookingFrom" className="text-xs text-zinc-600">First day</Label>
        <Input id="bookingFrom" name="bookingFrom" type="date" {...bind("from")} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="bookingTo" className="text-xs text-zinc-600">Last day</Label>
        <Input id="bookingTo" name="bookingTo" type="date" {...bind("to")} />
      </div>
      <div className="col-span-2 space-y-1 sm:col-span-1">
        <Label htmlFor="bookingTotal" className="text-xs text-zinc-600">Booking total (AUD)</Label>
        <Input id="bookingTotal" name="bookingTotal" type="number" min="0" step="0.01" placeholder="From the contract" {...bind("total")} />
      </div>
    </div>
  );
}

// The centre's bookings, newest first, each editable on its own (outside the centre form)
function Bookings({ centerId, bookings, startAdding }: { centerId: string; bookings: BookingRow[]; startAdding: boolean }) {
  // null: nothing open · "new": adding · id: editing that booking
  const [editing, setEditing] = useState<string | null>(startAdding ? "new" : null);
  const [draft, setDraft] = useState({ from: "", to: "", total: "" });
  const [pending, start] = useTransition();

  const open = (b: BookingRow | null) => {
    setEditing(b?.id ?? "new");
    setDraft(b ? { from: b.from, to: b.to, total: b.total === null ? "" : String(b.total) } : { from: "", to: "", total: "" });
  };
  const save = () =>
    start(async () => {
      const fd = new FormData();
      fd.set("bookingFrom", draft.from);
      fd.set("bookingTo", draft.to);
      fd.set("bookingTotal", draft.total);
      const res = await saveBooking(centerId, editing === "new" ? null : editing, fd);
      if (!res.ok) return void toast.error(res.error);
      toast.success("Booking saved");
      setEditing(null);
    });
  const remove = (b: BookingRow) => {
    const paidNote = b.payments
      ? ` ${b.payments === 1 ? "Its payment stays" : `Its ${b.payments} payments stay`} in Expenses, no longer attached to a booking.`
      : "";
    if (!confirm(`Delete the booking ${dateLabel(b.from)} – ${dateLabel(b.to)}?${paidNote}`)) return;
    start(async () => {
      await deleteBooking(b.id);
      toast.success("Booking deleted");
    });
  };

  const editor = (
    <div className="space-y-3 rounded-lg border border-zinc-300 bg-white p-3">
      <BookingFields value={draft} onChange={setDraft} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
          Cancel
        </Button>
        <Button type="button" size="sm" onClick={save} disabled={pending}>
          {pending ? "Saving…" : "Save booking"}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-2 border-t border-zinc-200 pt-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-zinc-900">Bookings</h3>
        {editing !== "new" && (
          <Button type="button" variant="outline" size="sm" onClick={() => open(null)}>
            <Plus className="h-4 w-4" /> Add booking
          </Button>
        )}
      </div>
      {editing === "new" && editor}
      {bookings.length === 0 && editing !== "new" && <p className="text-sm text-zinc-500">No bookings yet.</p>}
      <ul className="space-y-2">
        {bookings.map((b) =>
          editing === b.id ? (
            <li key={b.id}>{editor}</li>
          ) : (
            <li key={b.id} className="flex items-start justify-between gap-2 rounded-lg border border-zinc-200 p-3 text-sm">
              <div>
                <div className="font-medium text-zinc-900">
                  {dateLabel(b.from)} – {dateLabel(b.to)}
                </div>
                <div className="text-xs text-zinc-500">
                  {b.total === null ? "No total entered" : `Total ${money(b.total)}`} · Paid {money(b.paid)}
                  {b.payments ? ` (${b.payments} payment${b.payments === 1 ? "" : "s"})` : ""}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button type="button" variant="ghost" size="icon" aria-label="Edit booking" onClick={() => open(b)}>
                  <Pencil className="h-4 w-4 text-zinc-500" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Delete booking" disabled={pending} onClick={() => remove(b)}>
                  <Trash2 className="h-4 w-4 text-red-500" />
                </Button>
              </div>
            </li>
          )
        )}
      </ul>
    </div>
  );
}

export function NewCenterButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> New center
      </Button>
      <CenterDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
