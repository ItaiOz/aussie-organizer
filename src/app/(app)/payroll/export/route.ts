import ExcelJS from "exceljs";
import { auth } from "../../../../../auth";
import { prisma } from "@/lib/prisma";
import { businessTodayUTC, dateOnlyUTC } from "@/lib/format";
import { addDaysUTC, dayLabel } from "@/lib/season";
import { selectedSeason } from "@/lib/season-server";
import { ACCOMMODATION_FULL_NIGHTS, accommodationFor, accommodationNights, dayPay as ruleDayPay } from "@/lib/metrics";

export const dynamic = "force-dynamic";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const mondayOf = (d: Date) => addDaysUTC(d, -((d.getUTCDay() + 6) % 7));
const weekday = (d: Date) => d.toLocaleDateString("en-AU", { weekday: "short", timeZone: "UTC" });
const MONEY = '"$"#,##0';

// One person's payroll for a date range, as an Excel file: a summary, then each Monday–Sunday week day by day.
// Same rule as Weekly payroll: each day pays commission on own sales, or the daily base if that's higher.
// Accommodation is weekly (6 nights): days worked + 1 nights, out of 6, counting the days worked
// inside the range (5 or more days is the full week).
export async function GET(req: Request) {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session?.user || role === "staff") return new Response("Unauthorized", { status: 401 });

  const url = new URL(req.url);
  const employeeId = url.searchParams.get("employee") ?? "";
  const from = dateOnlyUTC(url.searchParams.get("from") || iso((await selectedSeason()).season.from));
  const to = dateOnlyUTC(url.searchParams.get("to") || iso(businessTodayUTC()));
  if (isNaN(from.getTime()) || isNaN(to.getTime()) || from > to) return new Response("Invalid date range", { status: 400 });

  const employee = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!employee) return new Response("Employee not found", { status: 404 });

  const firstMonday = mondayOf(from);
  const lastSunday = addDaysUTC(mondayOf(to), 6);
  const [sales, extras, paid] = await Promise.all([
    prisma.employeeSale.findMany({
      where: { employeeId, dailySale: { date: { gte: from, lte: to } } },
      select: { amount: true, dailySale: { select: { date: true, center: { select: { name: true } } } } },
    }),
    prisma.payrollExtra.findMany({
      where: { employeeId, weekStart: { gte: firstMonday, lte: to } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.weeklyPayroll.findMany({
      where: { employeeId, status: "paid", weekStartDate: { gte: firstMonday, lte: lastSunday } },
      select: { weekStartDate: true, totalAmount: true, paidAt: true, paymentMethod: true, cashAmount: true },
    }),
  ]);

  const base = employee.dailyBase;
  const pct = employee.commissionPct;
  const accom = employee.accommodation ?? 0;
  const ratesSet = base !== null && pct !== null;

  // Days worked: own sales summed per day (a person can be on more than one report a day)
  const days = new Map<string, { date: Date; sales: number; centres: Set<string> }>();
  for (const s of sales) {
    const k = iso(s.dailySale.date);
    const d = days.get(k) ?? { date: s.dailySale.date, sales: 0, centres: new Set<string>() };
    d.sales += s.amount;
    d.centres.add(s.dailySale.center.name);
    days.set(k, d);
  }
  const KIND = { base: "Base", commission: "Commission" } as const;
  const payOfDay = (amount: number) => (ratesSet ? ruleDayPay(amount, base!, pct!) : null);

  type Week = {
    start: Date;
    rangeFrom: Date;
    rangeTo: Date;
    days: { date: Date; sales: number; centres: string; kind: string; pay: number | null }[];
    extras: { reason: string; amount: number }[];
    accommodation: number;
    paid?: { amount: number; paidAt: Date | null; how: string };
  };
  const weeks: Week[] = [];
  for (let mon = firstMonday; mon <= to; mon = addDaysUTC(mon, 7)) {
    const sun = addDaysUTC(mon, 6);
    const rangeFrom = mon < from ? from : mon;
    const rangeTo = sun > to ? to : sun;
    const wd = [...days.values()]
      .filter((d) => d.date >= rangeFrom && d.date <= rangeTo)
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .map((d) => ({
        date: d.date,
        sales: d.sales,
        centres: [...d.centres].join(", "),
        kind: payOfDay(d.sales) ? KIND[payOfDay(d.sales)!.kind] : "—",
        pay: payOfDay(d.sales)?.pay ?? null,
      }));
    const wx = extras.filter((x) => iso(x.weekStart) === iso(mon)).map((x) => ({ reason: x.reason, amount: x.amount }));
    if (!wd.length && !wx.length) continue;
    const p = paid.find((x) => iso(x.weekStartDate) === iso(mon));
    weeks.push({
      start: mon,
      rangeFrom,
      rangeTo,
      days: wd,
      extras: wx,
      accommodation: accommodationFor(wd.length, accom),
      paid: p && {
        amount: p.totalAmount,
        paidAt: p.paidAt,
        how:
          p.paymentMethod === "split"
            ? `$${p.cashAmount.toFixed(2)} cash + $${(p.totalAmount - p.cashAmount).toFixed(2)} account`
            : p.paymentMethod === "cash" ? "cash" : "account",
      },
    });
  }

  const all = weeks.flatMap((w) => w.days);
  const low = all.filter((d) => d.kind === KIND.base);
  const high = all.filter((d) => d.kind === KIND.commission);
  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((t, x) => t + f(x), 0);
  const basePay = sum(low, (d) => d.pay ?? 0);
  const commission = sum(high, (d) => d.pay ?? 0);
  const extraTotal = sum(weeks, (w) => sum(w.extras, (x) => x.amount));
  const accomTotal = sum(weeks, (w) => w.accommodation);
  const total = basePay + commission + extraTotal - accomTotal;

  // ---- Workbook
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Payroll", { views: [{ showGridLines: false }] });
  ws.columns = [{ width: 14 }, { width: 8 }, { width: 30 }, { width: 13 }, { width: 13 }, { width: 13 }];
  const bold = { bold: true };
  const fill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

  const title = ws.addRow([`${employee.fullName} – payroll`]);
  title.font = { bold: true, size: 14 };
  ws.addRow([`${dayLabel(from)} ${from.getUTCFullYear()} – ${dayLabel(to)} ${to.getUTCFullYear()}`]).font = { color: { argb: "FF71717A" } };
  ws.addRow([
    ratesSet
      ? `Rates: $${base} daily base · ${pct}% commission · $${accom} accommodation a week`
      : "Rates not set: pay can't be calculated",
  ]).font = { color: { argb: "FF71717A" } };
  ws.addRow([]);

  const summary: [string, number | string, boolean?][] = [
    ["Days worked", all.length],
    ["  Days on commission", high.length],
    ["  Days on base (commission was lower)", low.length],
    ["Total sales", sum(all, (d) => d.sales), true],
    [`Base pay (${low.length} × $${base ?? 0})`, basePay, true],
    ["Commission", commission, true],
    ["Extra payments and deductions", extraTotal, true],
    ["Accommodation", -accomTotal, true],
  ];
  const sh = ws.addRow(["Summary"]);
  sh.font = bold;
  sh.getCell(1).fill = fill("FFE4E4E7");
  ws.mergeCells(sh.number, 1, sh.number, 4);
  for (const [label, value, isMoney] of summary) {
    const r = ws.addRow([label, null, null, value]);
    ws.mergeCells(r.number, 1, r.number, 3);
    if (isMoney) r.getCell(4).numFmt = MONEY;
  }
  const tr = ws.addRow(["Total pay", null, null, ratesSet ? total : "—"]);
  ws.mergeCells(tr.number, 1, tr.number, 3);
  tr.font = bold;
  tr.getCell(4).numFmt = MONEY;
  tr.eachCell((c) => (c.border = { top: { style: "thin" } }));
  ws.addRow([]);

  for (const w of weeks) {
    const partial = iso(w.rangeFrom) !== iso(w.start) || iso(w.rangeTo) !== iso(addDaysUTC(w.start, 6));
    const head = ws.addRow([
      `Week ${dayLabel(w.start)} – ${dayLabel(addDaysUTC(w.start, 6))}` +
        (partial ? `  (in range: ${dayLabel(w.rangeFrom)} – ${dayLabel(w.rangeTo)})` : ""),
    ]);
    head.font = bold;
    ws.mergeCells(head.number, 1, head.number, 6);
    head.getCell(1).fill = fill("FFDBEAFE");
    const cols = ws.addRow(["Date", "Day", "Centre", "Sales", "Paid as", "Pay"]);
    cols.font = { bold: true, color: { argb: "FF52525B" } };
    for (const d of w.days) {
      const r = ws.addRow([d.date, weekday(d.date), d.centres, d.sales, d.kind, d.pay ?? "—"]);
      r.getCell(1).numFmt = "dd/mm/yyyy";
      r.getCell(4).numFmt = MONEY;
      r.getCell(6).numFmt = MONEY;
    }
    for (const x of w.extras) {
      const r = ws.addRow([x.amount < 0 ? "Deduction" : "Extra", null, x.reason, null, null, x.amount]);
      r.getCell(6).numFmt = MONEY;
      r.font = { color: { argb: x.amount < 0 ? "FFBE123C" : "FF047857" } };
    }
    if (w.accommodation) {
      const nights = accommodationNights(w.days.length);
      const r = ws.addRow([
        "Accommodation",
        null,
        nights < ACCOMMODATION_FULL_NIGHTS ? `$${accom} × ${nights}/6 nights (${w.days.length} days worked)` : `$${accom} a week`,
        null,
        null,
        -w.accommodation,
      ]);
      r.getCell(6).numFmt = MONEY;
      r.font = { color: { argb: "FFBE123C" } };
    }
    const weekTotal =
      sum(w.days, (d) => d.pay ?? 0) + sum(w.extras, (x) => x.amount) - w.accommodation;
    const t = ws.addRow([
      "Week total",
      null,
      w.paid ? `Paid ${w.paid.paidAt ? dayLabel(w.paid.paidAt) : ""} ($${Math.round(w.paid.amount)}, ${w.paid.how})` : "Not paid",
      sum(w.days, (d) => d.sales),
      null,
      ratesSet ? weekTotal : "—",
    ]);
    t.font = bold;
    t.getCell(4).numFmt = MONEY;
    t.getCell(6).numFmt = MONEY;
    t.eachCell((c) => (c.border = { top: { style: "thin" } }));
    ws.addRow([]);
  }
  if (!weeks.length) ws.addRow(["No days worked in this range."]);

  const buf = await wb.xlsx.writeBuffer();
  const name = `${employee.fullName} - payroll ${dayLabel(from)} - ${dayLabel(to)}.xlsx`.replace(/[^\w .,\-–]/g, "");
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="payroll.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
    },
  });
}
