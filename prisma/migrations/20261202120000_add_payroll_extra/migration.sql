-- CreateTable
CREATE TABLE "PayrollExtra" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "weekStart" TIMESTAMP(3) NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollExtra_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PayrollExtra_employeeId_weekStart_idx" ON "PayrollExtra"("employeeId", "weekStart");

-- AddForeignKey
ALTER TABLE "PayrollExtra" ADD CONSTRAINT "PayrollExtra_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

