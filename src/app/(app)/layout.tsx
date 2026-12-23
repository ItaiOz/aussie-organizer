import { auth } from "../../../auth";
import { AppShell, type SeasonPick } from "@/components/sidebar";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { selectedSeason } from "@/lib/season-server";
import { overlapsSeason, seasonRangeLabel, selectableSeasons } from "@/lib/season";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { season, current } = await selectedSeason();
  // Seasons with a booking or sales are marked in the picker
  const [bookings, sales] = await Promise.all([
    prisma.booking.findMany({ select: { from: true, to: true } }),
    prisma.dailySale.aggregate({ _min: { date: true }, _max: { date: true } }),
  ]);
  const pick: SeasonPick = {
    selected: season.key,
    current: current.key,
    options: selectableSeasons(current).map((s) => ({
      key: s.key,
      label: s.label,
      year: s.year,
      quarter: s.quarter,
      range: seasonRangeLabel(s),
      hasData:
        bookings.some((b) => overlapsSeason(s, b.from, b.to)) ||
        (!!sales._min.date && !!sales._max.date && overlapsSeason(s, sales._min.date, sales._max.date)),
    })),
  };
  return (
    <AppShell username={session.user.name ?? "user"} season={pick}>
      {children}
    </AppShell>
  );
}
