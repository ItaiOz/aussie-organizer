import { prisma } from "@/lib/prisma";
import { PageHeader, PageBody } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { money, fmtDate } from "@/lib/format";
import { format } from "date-fns";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExpenseFormDialog } from "./expense-form-dialog";
import { DeleteExpenseButton } from "./delete-expense-button";
import { EXPENSE_CATEGORIES, EXPENSE_PAID_BY } from "./categories";
import { RankedBarChart } from "@/components/ranked-bar-chart";
import { Tip } from "@/components/tip";
import { endOfDayExpenseLines } from "./end-of-day";
import { salaryExpenseLines } from "./salaries";

export const dynamic = "force-dynamic";

// "Who paid" block: one colour per payer (dot), whole dollars
const PAYER_DOT: Record<string, string> = {
  Account: "bg-sky-500",
  "Moshe and Eitan": "bg-violet-500",
  Eitan: "bg-emerald-500",
  Moshe: "bg-amber-500",
};
const WHOLE_AUD = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });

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

function ExpenseTable({ rows, showCategory }: { rows: ExpenseRow[]; showCategory: boolean }) {
  const cols = showCategory ? 7 : 6;
  return (
    <Card>
      <CardContent className="p-0">
        <Table>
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
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={cols} className="text-center text-zinc-500 py-12">
                  No expenses yet.
                </TableCell>
              </TableRow>
            )}
            {rows.map((e) => (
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
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export default async function ExpensesPage() {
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

  // Who paid: the fixed list, then anything else in the data (e.g. "Cash" for end-of-day lines)
  const payers = [
    ...EXPENSE_PAID_BY,
    ...Array.from(new Set(expenses.map((e) => e.paidBy))).filter(
      (x) => !(EXPENSE_PAID_BY as readonly string[]).includes(x)
    ),
  ];
  const byPayer = payers
    .map((payer) => {
      const rows = expenses.filter((e) => e.paidBy === payer);
      const allTime = rows.reduce((s, e) => s + e.amount, 0);
      return {
        id: payer,
        payer: payer === "Cash" ? "Cash (end-of-day)" : payer,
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
              <a href="/expenses/export" download>
                <Download className="h-4 w-4" /> Export to Excel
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
                  <div key={r.id} className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${PAYER_DOT[r.id] ?? "bg-zinc-400"}`} />
                      <span className="truncate">{r.payer}</span>
                    </div>
                    <div className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-900">
                      {WHOLE_AUD.format(r.allTime ?? 0)}
                    </div>
                    <div className="text-xs tabular-nums text-zinc-500">
                      {r.share !== null ? `${(r.share * 100).toFixed(1)}%` : "—"}
                    </div>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="all">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="all">All</TabsTrigger>
            {categories.map((c) => (
              <TabsTrigger key={c} value={c}>
                {c}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="all">
            <ExpenseTable rows={expenses} showCategory />
          </TabsContent>
          {categories.map((c) => (
            <TabsContent key={c} value={c}>
              <ExpenseTable rows={expenses.filter((e) => e.category === c)} showCategory={false} />
            </TabsContent>
          ))}
        </Tabs>
      </PageBody>
    </>
  );
}
