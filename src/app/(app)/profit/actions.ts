"use server";
import { revalidatePath } from "next/cache";
import { auth } from "../../../../auth";
import { prisma } from "@/lib/prisma";
import type { PlanInputs } from "@/lib/profit";
import { seasonFromKey } from "@/lib/season";

export type PlanSave = { centerId: string; plan: PlanInputs };

const valid = (n: number) => Number.isFinite(n) && n >= 0 && n <= 10_000_000;

// Save the Profit calculator's numbers for one or more centres in a season (whole dollars).
export async function savePlans(season: string, items: PlanSave[]) {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session?.user || role === "staff") return { ok: false, error: "Not allowed" } as const;
  if (!seasonFromKey(season)) return { ok: false, error: "Unknown season" } as const;
  if (items.length === 0 || items.length > 100) return { ok: false, error: "Nothing to save" } as const;

  for (const { plan } of items) {
    const values = [plan.projectedSales, plan.accommodation, plan.car, plan.petrol, plan.other];
    if (!values.every(valid)) return { ok: false, error: "Amounts must be $0 or more" } as const;
  }
  const ids = [...new Set(items.map((i) => i.centerId))];
  if ((await prisma.shoppingCenter.count({ where: { id: { in: ids } } })) !== ids.length)
    return { ok: false, error: "Centre not found" } as const;

  const saved = await prisma.$transaction(
    items.map(({ centerId, plan }) => {
      const data = {
        projectedSales: Math.round(plan.projectedSales),
        accommodation: Math.round(plan.accommodation),
        car: Math.round(plan.car),
        petrol: Math.round(plan.petrol),
        other: Math.round(plan.other),
      };
      return prisma.profitPlan.upsert({
        where: { centerId_season: { centerId, season } },
        create: { centerId, season, ...data },
        update: data,
      });
    })
  );
  revalidatePath("/profit");
  return { ok: true, savedAt: Object.fromEntries(saved.map((p) => [p.centerId, p.updatedAt.toISOString()])) } as const;
}
