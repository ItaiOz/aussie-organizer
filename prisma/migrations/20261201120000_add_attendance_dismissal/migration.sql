-- CreateTable
CREATE TABLE "AttendanceDismissal" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "weekStart" TIMESTAMP(3) NOT NULL,
    "daysMissing" INTEGER NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceDismissal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceDismissal_employeeId_weekStart_key" ON "AttendanceDismissal"("employeeId", "weekStart");

-- AddForeignKey
ALTER TABLE "AttendanceDismissal" ADD CONSTRAINT "AttendanceDismissal_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

