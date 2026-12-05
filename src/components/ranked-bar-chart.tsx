"use client";
import { useSyncExternalStore } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LabelList,
} from "recharts";
import { money } from "@/lib/format";

// Ranked bars, largest first, one value per label (expense categories, salespeople).
// Categories: horizontal bars, names on the left (or vertical bars with `vertical`).
// People: vertical bars on wider screens, horizontal on phones.
// One hue per chart; paired charts use validated slots 1 and 2 so they read as different measures.
const COLORS = { blue: "#2a78d6", orange: "#eb6834" } as const;

type Row = { name: string; value: number };

// Phones get horizontal bars: names on the left read better than 8 squeezed labels.
const PHONE = "(max-width: 639px)";
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const usePhone = () => useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches, () => false);

const fmt = (kind: "money" | "percent", v: number) =>
  kind === "money" ? money(v) : `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
const axisFmt = (kind: "money" | "percent", v: number) =>
  kind === "money"
    ? v >= 10000
      ? `$${Math.round(v / 1000)}k`
      : `$${v.toLocaleString("en-AU", { maximumFractionDigits: 0 })}` // small values: $500, $1,000 (not "$1k" twice)
    : `${Math.round(v * 100)}%`;

// Value written bottom-to-top inside the bar; bars too short for the text get it just above instead.
function VerticalLabel({ x, y, width, height, text }: { x: number; y: number; width: number; height: number; text: string }) {
  const needed = text.length * 6.6 + 12; // ~px of 11px text plus padding
  const cx = x + width / 2;
  const inside = height >= needed;
  const ty = inside ? y + height - 6 : y - 6;
  return (
    <text
      x={cx}
      y={ty}
      transform={`rotate(-90 ${cx} ${ty})`}
      textAnchor="start"
      dominantBaseline="central"
      fontSize={11}
      fontWeight={inside ? 600 : 400}
      fill={inside ? "#ffffff" : "#3f3f46"}
    >
      {text}
    </text>
  );
}

// Horizontal bar: name inside the bar, amount just past its end. A bar too short for its name gets
// the name just past the end instead, then the amount.
// Names shown vertically under the bars (used for people, where many labels sit side by side)
function VerticalTick({
  x,
  y,
  payload,
  show = (v) => v,
}: {
  x?: number;
  y?: number;
  payload?: { value: string };
  show?: (name: string) => string;
}) {
  const ty = (y ?? 0) + 6;
  return (
    <text x={x} y={ty} transform={`rotate(-90 ${x} ${ty})`} textAnchor="end" dominantBaseline="central" fontSize={11} fill="#52525b">
      {show(payload?.value ?? "")}
    </text>
  );
}

export function RankedBarChart({
  data,
  kind,
  label,
  color,
  people = false,
  vertical = false,
}: {
  data: Row[];
  kind: "money" | "percent";
  label: string;
  color: keyof typeof COLORS;
  // People mode: first names only (full name if two share a first name), shown vertically
  people?: boolean;
  // Always vertical bars, phones included: names written up the bars, amounts underneath
  vertical?: boolean;
}) {
  const sorted = data
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
  const firstCount = new Map<string, number>();
  for (const d of sorted) {
    const first = d.name.split(" ")[0];
    firstCount.set(first, (firstCount.get(first) ?? 0) + 1);
  }
  const shortName = (name: string) => {
    const first = name.split(" ")[0];
    return people && firstCount.get(first) === 1 ? first : name;
  };
  const rows = sorted.map((d) => ({ ...d, name: shortName(d.name), fullName: d.name }));
  const fullNameOf = (short: string) => rows.find((r) => r.name === short)?.fullName ?? short;
  const valueOf = (name: string) => fmt(kind, rows.find((r) => r.name === name)?.value ?? 0);
  // Vertical mode swaps them: the amount is the label under the bar, the name sits on the bar
  const under = (name: string) => (vertical ? valueOf(name) : name);
  const longest = Math.max(...rows.map((r) => under(r.name).length), 1);
  const phone = usePhone();
  if (rows.length === 0)
    return <p className="text-sm text-zinc-500">Nothing to show yet.</p>;
  const tooltip = (
    <Tooltip
      cursor={{ fill: "#f4f4f5" }}
      contentStyle={{ borderRadius: 8, border: "1px solid #e4e4e7", fontSize: 12 }}
      labelFormatter={(l) => fullNameOf(String(l))}
      formatter={(v) => [fmt(kind, Number(v)), label]}
    />
  );
  if (!vertical && (phone || !people)) {
    return (
      <div style={{ height: rows.length * 34 + 16 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 84, left: 0, bottom: 0 }} barCategoryGap="20%">
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="name"
              width={phone ? 112 : 136}
              interval={0}
              tick={{ fontSize: 11, fill: "#52525b" }}
              axisLine={false}
              tickLine={false}
            />
            {tooltip}
            <Bar dataKey="value" fill={COLORS[color]} radius={[0, 4, 4, 0]}>
              <LabelList
                dataKey="value"
                position="right"
                formatter={(v) => fmt(kind, Number(v))}
                style={{ fontSize: 11, fill: "#3f3f46" }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }
  return (
    <div className="h-80">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          margin={{ top: 20, right: 8, left: 0, bottom: 8 }}
          barCategoryGap="22%"
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#e4e4e7"
            vertical={false}
          />
          <XAxis
            dataKey="name"
            interval={0}
            height={Math.ceil(longest * 6.5) + 14}
            tick={<VerticalTick show={under} />}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#71717a" }}
            tickFormatter={(v) => axisFmt(kind, Number(v))}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          {tooltip}
          <Bar dataKey="value" fill={COLORS[color]} radius={[4, 4, 0, 0]}>
            <LabelList
              dataKey="value"
              content={(p) => (
                <VerticalLabel
                  x={Number(p.x)}
                  y={Number(p.y)}
                  width={Number(p.width)}
                  height={Number(p.height)}
                  text={vertical ? (rows[Number(p.index)]?.name ?? "") : fmt(kind, Number(p.value))}
                />
              )}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
