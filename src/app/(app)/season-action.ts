"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { SEASON_COOKIE } from "@/lib/season-server";
import { seasonFromKey } from "@/lib/season";

// Pick the season the manager pages show. No expiry, so the browser forgets it when it closes
// and the pages go back to the current season.
export async function setSeason(key: string | null) {
  const store = await cookies();
  const season = seasonFromKey(key);
  if (!season) store.delete(SEASON_COOKIE);
  else store.set(SEASON_COOKIE, season.key, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  revalidatePath("/", "layout");
}
