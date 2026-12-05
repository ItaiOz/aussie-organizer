import { prisma } from "@/lib/prisma";
import { PageHeader, PageBody } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Link from "next/link";
import { money, fmtDate } from "@/lib/format";
import { format } from "date-fns";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExpenseFormDialog } from "./expense-form-dialog";
import { DeleteExpenseButton } from "./delete-expense-button";
import { EXPENSE_CATEGORIES, EXPENSE_PAID_BY } from "./categories";
import { RankedBarChart } from "@/components/ranked-bar-chart";
import { Tip } from "@/components/tip";
import { PagedTable } from "./show-more-rows";
import { ExpenseFilters } from "./expense-filters";
import { endOfDayExpenseLines } from "./end-of-day";
import { salaryExpenseLines } from "./salaries";

export const dynamic = "force-dynamic";

// "Who paid" block: one colour per payer (dot), whole dollars
const PAYER_DOT: Record<string, string> = {
  Account: "bg-sky-500",
  "Moshe and Eitan": "bg-violet-500",
  Eitan: "bg-emerald-500",
  Moshe: "bg-amber-500",
  Cash: "bg-lime-500",
};

type ExpenseRow = {
  id: string;
  title: string;
  amount: number;
  category: string;
  paidBy: string;
  datePaid: Date;
  notes: string | null;
  // Calculated line (end-of-day expenses, paid salaries): read-only here, autoTip says where it comes from
  auto?: boolean;
  autoTip?: string;
};

function ExpenseTable({
  rows,
  showCategory,
  toolbar,
  resetKey,
}: {
  rows: ExpenseRow[];
  showCategory: boolean;
  toolbar?: React.ReactNode;
  // Changes when the filter changes: the list goes back to its first 20 rows (the toolbar keeps its state)
  resetKey?: string;
}) {
  const cols = showCategory ? 7 : 6;
  // Long lists show 20 rows at a time (newest first), with "Show more" for the next 20
  return (
    <Card>
      {toolbar && <div className="border-b border-zinc-200 px-4 py-3">{toolbar}</div>}
      <CardContent className="p-0">
        <PagedTable
          key={resetKey}
          head={
          <TableHeader>
            <TableRow>
              <TableHead>Date paid</TableHead>
              <TableHead>Title</TableHead>
              {showCategory && <TableHead>Category</TableHead>}
              <TableHead>Paid by</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Notes</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          }
          empty={
              <TableRow>
                <TableCell colSpan={cols} className="text-center text-zinc-500 py-12">
                  No expenses yet.
                </TableCell>
              </TableRow>
          }
          rows={rows.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="text-zinc-600 whitespace-nowrap">{fmtDate(e.datePaid)}</TableCell>
                <TableCell className="font-medium">{e.title}</TableCell>
                {showCategory && <TableCell className="text-zinc-600">{e.category}</TableCell>}
                <TableCell className="text-zinc-600">{e.paidBy}</TableCell>
                <TableCell className="text-right font-semibold">{money(e.amount)}</TableCell>
                <TableCell className="text-zinc-500 text-sm">{e.notes ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {e.auto ? (
                    <Tip content={e.autoTip ?? "Calculated automatically."}>
                      <span className="text-xs text-zinc-400">Auto</span>
                    </Tip>
                  ) : (
                    <>
                      <ExpenseFormDialog
                        expense={{
                          id: e.id,
                          title: e.title,
                          amount: e.amount,
                          category: e.category,
                          paidBy: e.paidBy,
                          datePaid: format(e.datePaid, "yyyy-MM-dd"),
                          notes: e.notes,
                        }}
                      />
                      <DeleteExpenseButton id={e.id} title={e.title} />
                    </>
                  )}
                </TableCell>
              </TableRow>
          ))}
        />
      </CardContent>
    </Card>
  );
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const [manualExpenses, salesAgg, endOfDay, salaries] = await Promise.all([
    prisma.expense.findMany({
      orderBy: [{ datePaid: "desc" }, { createdAt: "desc" }],
    }),
    prisma.dailySale.aggregate({ _sum: { cashAmount: true, cardAmount: true } }),
    endOfDayExpenseLines(),
    salaryExpenseLines(),
  ]);
  // Expenses entered here, the weekly end-of-day lines from daily reports, and salaries marked paid; newest first
  const expenses: ExpenseRow[] = [...manualExpenses, ...endOfDay, ...salaries].sort(
    (a, b) => b.datePaid.getTime() - a.datePaid.getTime()
  );
  // Gross income = all sales before refunds (cash + credit), all time
  const grossIncome = (salesAgg._sum.cashAmount ?? 0) + (salesAgg._sum.cardAmount ?? 0);

  // Include any categories present in data but no longer in the fixed list
  const categories = [
    ...EXPENSE_CATEGORIES,
    ...Array.from(new Set(expenses.map((e) => e.category))).filter(
      (c) => !(EXPENSE_CATEGORIES as readonly string[]).includes(c)
    ),
  ];

  const totals = categories.map((cat) => {
    const rows = expenses.filter((e) => e.category === cat);
    return { cat, allTime: rows.reduce((s, e) => s + e.amount, 0) };
  });
  const grand = { allTime: totals.reduce((s, t) => s + t.allTime, 0) };

  // Who paid: the fixed list, then anything else in the data. "Cash" covers both cash expenses entered here
  // and end-of-day expenses taken out of a centre's cash.
  const payers = [
    ...EXPENSE_PAID_BY,
    ...Array.from(new Set(expenses.map((e) => e.paidBy))).filter(
      (x) => !(EXPENSE_PAID_BY as readonly string[]).includes(x)
    ),
  ];
  // Filters from the address (?paidBy=Cash&category=Petrol): one choice each, unknown values are ignored
  const pick = (v: string | string[] | undefined, allowed: readonly string[]) => {
    const wanted = new Set((Array.isArray(v) ? v : [v ?? ""]).flatMap((x) => x.split(",")).map((x) => x.trim()));
    return allowed.filter((a) => wanted.has(a)).slice(0, 1);
  };
  const paidByFilter = pick(params.paidBy, payers);
  const categoryFilter = pick(params.category, categories);
  const filtered = paidByFilter.length > 0 || categoryFilter.length > 0;
  const shown = expenses.filter(
    (e) =>
      (!paidByFilter.length || paidByFilter.includes(e.paidBy)) &&
      (!categoryFilter.length || categoryFilter.includes(e.category))
  );
  const hrefWith = (paidBy: string[], category: string[], base = "/expenses") => {
    const q = new URLSearchParams();
    if (paidBy.length) q.set("paidBy", paidBy.join(","));
    if (category.length) q.set("category", category.join(","));
    const qs = q.toString();
    return qs ? `${base}?${qs}` : base;
  };
  const exportHref = hrefWith(paidByFilter, categoryFilter, "/expenses/export");
  // Who paid cards add or remove that payer from the filter
  // A payer card filters to that payer; clicking it again clears the filter
  const togglePayer = (p: string) => (paidByFilter.includes(p) ? [] : [p]);

  const byPayer = payers
    .map((payer) => {
      const rows = expenses.filter((e) => e.paidBy === payer);
      const allTime = rows.reduce((s, e) => s + e.amount, 0);
      return {
        id: payer,
        payer,
        allTime: allTime || null,
        share: grand.allTime > 0 && allTime ? allTime / grand.allTime : null,
      };
    })
    .filter((r) => r.allTime);

  return (
    <>
      <PageHeader
        title="Expenses"
        description="Business expenses by category (AUD)"
        action={
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <a href={exportHref} download>
                <Download className="h-4 w-4" /> {filtered ? "Export filtered to Excel" : "Export to Excel"}
              </a>
            </Button>
            <ExpenseFormDialog />
          </div>
        }
      />
      <PageBody>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
          <Card className="min-w-0 flex flex-col">
            <CardHeader>
              <CardTitle>Expenses by category (all time)</CardTitle>
              <p className="text-xs text-zinc-500">Total spent: {money(grand.allTime)}.</p>
            </CardHeader>
            <CardContent className="mt-auto">
              <RankedBarChart
                vertical
                kind="money"
                color="blue"
                label="All time"
                data={totals.map((t) => ({ name: t.cat, value: t.allTime }))}
              />
            </CardContent>
          </Card>
          <Card className="min-w-0 flex flex-col">
            <CardHeader>
              <CardTitle>Each category as % of gross income</CardTitle>
              <p className="text-xs text-zinc-500">
                Gross income (all sales before refunds): {money(grossIncome)}. Over 100% means that category alone cost
                more than everything sold so far.
              </p>
            </CardHeader>
            <CardContent className="mt-auto">
              {grossIncome > 0 ? (
                <RankedBarChart
                  vertical
                  kind="percent"
                  color="orange"
                  label="Of gross income"
                  data={totals.map((t) => ({ name: t.cat, value: t.allTime / grossIncome }))}
                />
              ) : (
                <p className="text-sm text-zinc-500">No sales yet.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="mb-6">
          <CardHeader className="pb-3">
            <CardTitle>Who paid (all time)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
              {[...byPayer]
                .sort((a, b) => (b.allTime ?? 0) - (a.allTime ?? 0))
                .map((r) => (
                  <Link
                    key={r.id}
                    href={hrefWith(togglePayer(r.id), categoryFilter)}
                    scroll={false}
                    title={paidByFilter.includes(r.id) ? `Remove ${r.id} from the filter` : `Add ${r.id} to the filter`}
                    className={`-m-2 block min-w-0 rounded-lg p-2 transition-colors hover:bg-zinc-50 ${
                      paidByFilter.includes(r.id) ? "bg-zinc-100 ring-1 ring-zinc-300" : ""
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${PAYER_DOT[r.id] ?? "bg-zinc-400"}`} />
                      <span className="truncate">{r.payer}</span>
                    </div>
                    <div className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-900">
                      {money(r.allTime)}
                    </div>
                    <div className="text-xs tabular-nums text-zinc-500">
                      {r.share !== null ? `${(r.share * 100).toFixed(1)}%` : "—"}
                    </div>
                  </Link>
                ))}
            </div>
          </CardContent>
        </Card>

        <ExpenseTable
          resetKey={`${paidByFilter.join(",")}|${categoryFilter.join(",")}`}
          rows={shown}
          showCategory={categoryFilter.length !== 1}
          toolbar={
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <ExpenseFilters
                payers={payers}
                categories={categories}
                paidBy={paidByFilter}
                category={categoryFilter}
                payerDot={PAYER_DOT}
              />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="text-sm text-zinc-600">
                  <span className="font-semibold text-zinc-900">{shown.length}</span> expense
                  {shown.length === 1 ? "" : "s"} ·{" "}
                  <span className="font-semibold text-zinc-900">{money(shown.reduce((t, e) => t + e.amount, 0))}</span>
                  {filtered && (
                    <>
                      {" "}
                      ·{" "}
                      <Link
                        href="/expenses"
                        scroll={false}
                        className="text-zinc-500 underline underline-offset-2 hover:text-zinc-800"
                      >
                        Clear
                      </Link>
                    </>
                  )}
                </p>
                <Button variant="outline" size="sm" asChild>
                  <a href={exportHref} download>
                    <Download className="h-4 w-4" /> {filtered ? "Export these" : "Export"}
                  </a>
                </Button>
              </div>
            </div>
          }
        />
      </PageBody>
    </>
  );
}
