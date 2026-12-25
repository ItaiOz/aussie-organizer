-- Split payroll payments: the part of a paid week paid in cash (the rest from the account)
ALTER TABLE "WeeklyPayroll" ADD COLUMN "cashAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;
