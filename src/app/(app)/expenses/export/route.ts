import ExcelJS from "exceljs";
import { format } from "date-fns";
import { auth } from "../../../../../auth";
import { prisma } from "@/lib/prisma";
import { endOfDayExpenseLines } from "../end-of-day";
import { salaryExpenseLines } from "../salaries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session?.user || role === "staff") return new Response("Unauthorized", { status: 401 });

  // Same rows as the Expenses page: entered expenses, weekly end-of-day lines, salaries marked paid
  const [manual, endOfDay, salaries] = await Promise.all([
    prisma.expense.findMany({ orderBy: [{ datePaid: "desc" }, { createdAt: "desc" }] }),
    endOfDayExpenseLines(),
    salaryExpenseLines(),
  ]);
  // Optional filters, the same as on the page: ?paidBy=Cash,Eitan&category=Petrol,Other
  const url = new URL(req.url);
  const list = (k: string) => (url.searchParams.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const paidBy = list("paidBy");
  const category = list("category");
  const expenses = [...manual, ...endOfDay, ...salaries]
    .filter((e) => (!paidBy.length || paidBy.includes(e.paidBy)) && (!category.length || category.includes(e.category)))
    .sort((a, b) => b.datePaid.getTime() - a.datePaid.getTime());

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Expenses", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "Date paid", key: "datePaid", width: 12, style: { numFmt: "dd/mm/yyyy" } },
    { header: "Title", key: "title", width: 32 },
    { header: "Category", key: "category", width: 16 },
    { header: "Paid by", key: "paidBy", width: 18 },
    { header: "Amount (AUD)", key: "amount", width: 14, style: { numFmt: '"$"#,##0.00' } },
    { header: "Notes", key: "notes", width: 40 },
  ];
  ws.getRow(1).font = { bold: true };

  for (const e of expenses) {
    ws.addRow({
      datePaid: e.datePaid,
      title: e.title,
      category: e.category,
      paidBy: e.paidBy,
      amount: e.amount,
      notes: e.notes ?? "",
    });
  }

  const totalRow = ws.addRow({
    title: "Total",
    amount: { formula: `SUM(E2:E${expenses.length + 1})`, result: expenses.reduce((s, e) => s + e.amount, 0) },
  });
  totalRow.font = { bold: true };
  ws.autoFilter = { from: "A1", to: `F${expenses.length + 1}` };

  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${[
        "expenses",
        paidBy.length && `paid-by-${paidBy.join("-")}`,
        category.join("-"),
        format(new Date(), "yyyy-MM-dd"),
      ]
        .filter(Boolean)
        .join("-")
        .replace(/[^\w.-]+/g, "-")}.xlsx"`,
    },
  });
}
