"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { setSeason } from "@/app/(app)/season-action";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Building2,
  Users,
  Receipt,
  ClipboardPen,
  Wallet,
  Banknote,
  Calculator,
  Settings,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  CalendarRange,
  ChevronUp,
  Check,
} from "lucide-react";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/centers", label: "Bookings", icon: Building2 },
  { href: "/employees", label: "Employees", icon: Users },
  { href: "/sales", label: "Sales", icon: Receipt },
  { href: "/entry", label: "Daily entry", icon: ClipboardPen },
  { href: "/payroll", label: "Weekly payroll", icon: Wallet },
  { href: "/expenses", label: "Expenses", icon: Banknote },
  { href: "/profit", label: "Profit calculator", icon: Calculator },
  { href: "/settings", label: "Settings", icon: Settings },
];

function NavLinks({ pathname }: { pathname: string }) {
  return (
    <>
      {NAV.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors",
              active ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"
            )}
          >
            <Icon className="h-4 w-4" />
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

function SignOut() {
  return (
    <form action="/api/signout" method="post">
      <button className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-zinc-700 hover:bg-zinc-100">
        <LogOut className="h-4 w-4" />
        Sign out
      </button>
    </form>
  );
}

// ---- Season picker (bottom of the menu)

export type SeasonOption = { key: string; label: string; year: number; quarter: number; range: string; hasData: boolean };
export type SeasonPick = { selected: string; current: string; options: SeasonOption[] };

function useSeasonChange() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const change = (key: string) =>
    start(async () => {
      await setSeason(key);
      router.refresh();
    });
  return { pending, change };
}

// Newest year first, quarters in order within a year
function byYear(options: SeasonOption[]) {
  const years = [...new Set(options.map((o) => o.year))].sort((a, b) => b - a);
  return years.map((y) => ({ year: y, options: options.filter((o) => o.year === y) }));
}

const selectedLabel = (s: SeasonPick) => s.options.find((o) => o.key === s.selected)?.label ?? s.selected;

// Desktop: a small line that opens a short list above it
function SeasonMenu({ season }: { season: SeasonPick }) {
  const [open, setOpen] = useState(false);
  const { pending, change } = useSeasonChange();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {open && (
        <div role="menu" className="absolute bottom-full left-0 right-0 mb-1 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg z-20">
          {byYear(season.options).map((g) => (
            <div key={g.year}>
              <div className="px-2 pt-2 pb-0.5 text-[11px] font-semibold text-zinc-500">{g.year}</div>
              {g.options.map((o) => {
                const on = o.key === season.selected;
                return (
                  <button
                    key={o.key}
                    role="menuitemradio"
                    aria-checked={on}
                    onClick={() => {
                      setOpen(false);
                      if (!on) change(o.key);
                    }}
                    className={cn(
                      "w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-zinc-100",
                      on && "bg-zinc-100",
                      o.hasData || on ? "text-zinc-900" : "text-zinc-400"
                    )}
                  >
                    <span className="w-6 font-semibold">Q{o.quarter}</span>
                    <span className={cn("flex-1", o.hasData || on ? "text-zinc-500" : "text-zinc-400")}>{o.range}</span>
                    {o.key === season.current && (
                      <span className="rounded bg-emerald-50 px-1 text-[10px] font-semibold uppercase text-emerald-700">now</span>
                    )}
                    {on && <Check className="h-3.5 w-3.5" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-xs text-zinc-600 hover:bg-zinc-100"
      >
        <CalendarRange className="h-3.5 w-3.5" />
        <span className="flex-1 text-left">
          Season <span className="font-semibold text-zinc-900">{pending ? "…" : selectedLabel(season)}</span>
        </span>
        <ChevronUp className={cn("h-3.5 w-3.5 transition-transform", !open && "rotate-180")} />
      </button>
    </div>
  );
}

// Phone: the phone's own picker
function SeasonSelect({ season }: { season: SeasonPick }) {
  const { pending, change } = useSeasonChange();
  return (
    <label className="flex items-center gap-2 px-3 py-1 text-sm text-zinc-600">
      <CalendarRange className="h-4 w-4 shrink-0" />
      Season
      <select
        value={season.selected}
        disabled={pending}
        onChange={(e) => change(e.target.value)}
        className="flex-1 min-w-0 rounded-md border border-zinc-200 bg-white px-2 py-2 text-base font-semibold text-zinc-900"
      >
        {byYear(season.options).map((g) => (
          <optgroup key={g.year} label={String(g.year)}>
            {g.options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
                {o.key === season.current ? " (now)" : ""}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

// Shown on every page while a season other than the current one is picked
function OtherSeasonBar({ season }: { season: SeasonPick }) {
  const { pending, change } = useSeasonChange();
  if (season.selected === season.current) return null;
  const current = season.options.find((o) => o.key === season.current)?.label ?? season.current;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-50 px-4 md:px-8 py-1.5 text-xs text-amber-900">
      <span>
        Showing <strong>{selectedLabel(season)}</strong>, not the current season.
      </span>
      <button onClick={() => change(season.current)} disabled={pending} className="underline hover:no-underline">
        Back to {current}
      </button>
    </div>
  );
}

export function AppShell({ username, season, children }: { username: string; season: SeasonPick; children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  // Close the drawer whenever navigation happens
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className="flex h-dvh flex-col">
      {/* Top bar: always on mobile; on md+ only when the sidebar is collapsed */}
      <header
        className={cn(
          "flex items-center justify-between border-b border-zinc-200 bg-white px-4 h-14 shrink-0",
          collapsed ? "" : "md:hidden"
        )}
      >
        <Link href="/dashboard" className="block font-semibold text-zinc-900 hover:text-zinc-600">Aussie Organizer</Link>
        <button
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          className="p-2 -mr-2 rounded-md text-zinc-700 hover:bg-zinc-100"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white flex flex-col shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200">
              <div>
                <Link href="/dashboard" onClick={() => setOpen(false)} className="block font-semibold text-zinc-900 hover:text-zinc-600">Aussie Organizer</Link>
                <div className="text-xs text-zinc-500 mt-0.5">Signed in as {username}</div>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="p-2 -mr-2 rounded-md text-zinc-700 hover:bg-zinc-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
              <NavLinks pathname={pathname} />
            </nav>
            <div className="p-3 border-t border-zinc-200 space-y-1">
              <SeasonSelect season={season} />
              <SignOut />
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop sidebar */}
        <aside className={cn("hidden w-60 shrink-0 border-r border-zinc-200 bg-white flex-col", !collapsed && "md:flex")}>
          <div className="px-6 py-5 border-b border-zinc-200 flex items-start justify-between">
          <div>
            <Link href="/dashboard" className="block font-semibold text-zinc-900 hover:text-zinc-600">Aussie Organizer</Link>
            <div className="text-xs text-zinc-500 mt-0.5">Signed in as {username}</div>
          </div>
          <button
            onClick={() => setCollapsed(true)}
            aria-label="Hide menu"
            className="p-1.5 -mr-2 rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>
          <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
            <NavLinks pathname={pathname} />
          </nav>
          <div className="p-3 border-t border-zinc-200 space-y-0.5">
            <SeasonMenu season={season} />
            <SignOut />
          </div>
        </aside>

        <main className="flex-1 min-h-0 overflow-y-auto">
          <OtherSeasonBar season={season} />
          {children}
        </main>
      </div>
    </div>
  );
}
