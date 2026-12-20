"use client";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Pick a date range and download one person's payroll as Excel (default: season start → today)
export function ExportDialog({
  person,
  defaultFrom,
  defaultTo,
  onClose,
}: {
  person: { id: string; name: string } | null;
  defaultFrom: string;
  defaultTo: string;
  onClose: () => void;
}) {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  useEffect(() => {
    if (person) {
      setFrom(defaultFrom);
      setTo(defaultTo);
    }
  }, [person, defaultFrom, defaultTo]);
  const valid = !!from && !!to && from <= to;
  const href = person
    ? `/payroll/export?employee=${encodeURIComponent(person.id)}&from=${from}&to=${to}`
    : "#";

  return (
    <Dialog open={!!person} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Export payroll</DialogTitle>
          <DialogDescription>{person?.name} · Excel file, day by day with a summary</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <Label htmlFor="export-from">From</Label>
            <Input id="export-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="export-to">To</Label>
            <Input id="export-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        {!valid && <p className="text-xs text-rose-600">“From” must be on or before “To”.</p>}
        <Button asChild disabled={!valid}>
          <a
            href={valid ? href : undefined}
            download
            onClick={(e) => (valid ? setTimeout(onClose, 300) : e.preventDefault())}
            aria-disabled={!valid}
            className={valid ? undefined : "pointer-events-none opacity-50"}
          >
            <Download className="mr-2 h-4 w-4" />
            Download
          </a>
        </Button>
        <p className="text-xs text-zinc-500">
          Accommodation is a 6-night week: each week takes off (days worked + 1)/6 of it, full from 5 days. In a week only partly in the range, only the days worked inside the range count.
        </p>
      </DialogContent>
    </Dialog>
  );
}
