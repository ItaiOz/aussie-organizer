-- Profit plans are per centre per season ("ProfitPlan_centerId_season_key"), so a centre can have
-- one for each season. Kept apart from the previous migration so the old app could still save plans
-- until this version was deployed.
DROP INDEX "ProfitPlan_centerId_key";
