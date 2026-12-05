"use client";
import { useState } from "react";
import { Table, TableBody } from "@/components/ui/table";
import { Button } from "@/components/ui/button";

const PAGE = 20;

// A table that shows its first 20 rows, then 20 more per click of "Show more". The button sits below the
// table (not inside it) so it stays in view on phones, where the table scrolls sideways.
export function PagedTable({ head, rows, empty }: { head: React.ReactNode; rows: React.ReactNode[]; empty: React.ReactNode }) {
  const [shown, setShown] = useState(PAGE);
  const left = rows.length - shown;
  return (
    <>
      <Table>
        {head}
        <TableBody>{rows.length ? rows.slice(0, shown) : empty}</TableBody>
      </Table>
      {left > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-zinc-100 py-3">
          <Button variant="outline" size="sm" onClick={() => setShown((n) => n + PAGE)}>
            Show {Math.min(PAGE, left)} more
          </Button>
          <span className="text-xs text-zinc-500">
            Showing {shown} of {rows.length}
          </span>
        </div>
      )}
    </>
  );
}
