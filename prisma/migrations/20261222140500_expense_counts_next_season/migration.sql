-- "Count in next quarter" on an expense paid ahead. Additive, default off.
ALTER TABLE "Expense" ADD COLUMN "countsNextSeason" BOOLEAN NOT NULL DEFAULT false;
