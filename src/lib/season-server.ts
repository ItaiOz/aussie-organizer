// The season a manager page shows: the one picked in the sidebar (a cookie that lasts until the
// browser closes), else the season today falls in (Brisbane time).
import { cookies } from "next/headers";
import { businessTodayUTC } from "./format";
import { seasonForDate, seasonFromKey, selectableSeasons, type Season } from "./season";

export const SEASON_COOKIE = "season";

export async function selectedSeason(): Promise<{ season: Season; current: Season; isCurrent: boolean }> {
  const current = seasonForDate(businessTodayUTC());
  const picked = seasonFromKey((await cookies()).get(SEASON_COOKIE)?.value);
  const season = picked && selectableSeasons(current).some((s) => s.key === picked.key) ? picked : current;
  return { season, current, isCurrent: season.key === current.key };
}
