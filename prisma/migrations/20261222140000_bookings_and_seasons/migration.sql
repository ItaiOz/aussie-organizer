-- Bookings: several per centre. Booking payments can link to one. Profit plans per season.
-- Additive only; the old one-plan-per-centre index is dropped in the next migration.

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "bookingId" TEXT,
ADD COLUMN     "coversFrom" TIMESTAMP(3),
ADD COLUMN     "coversTo" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ProfitPlan" ADD COLUMN     "season" TEXT NOT NULL DEFAULT '2026-Q4';

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "centerId" TEXT NOT NULL,
    "from" TIMESTAMP(3) NOT NULL,
    "to" TIMESTAMP(3) NOT NULL,
    "total" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Booking_centerId_idx" ON "Booking"("centerId");

-- CreateIndex
CREATE INDEX "Booking_from_to_idx" ON "Booking"("from", "to");

-- CreateIndex
CREATE INDEX "Expense_bookingId_idx" ON "Expense"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "ProfitPlan_centerId_season_key" ON "ProfitPlan"("centerId", "season");

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "ShoppingCenter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
