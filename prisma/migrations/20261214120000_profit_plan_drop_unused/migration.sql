-- DropForeignKey
ALTER TABLE "ApartmentAssignment" DROP CONSTRAINT "ApartmentAssignment_apartmentId_fkey";

-- DropForeignKey
ALTER TABLE "ApartmentAssignment" DROP CONSTRAINT "ApartmentAssignment_employeeId_fkey";

-- DropForeignKey
ALTER TABLE "Product" DROP CONSTRAINT "Product_supplierId_fkey";

-- DropForeignKey
ALTER TABLE "StockLevel" DROP CONSTRAINT "StockLevel_productId_fkey";

-- DropForeignKey
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_productId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseOrder" DROP CONSTRAINT "PurchaseOrder_supplierId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseOrderItem" DROP CONSTRAINT "PurchaseOrderItem_orderId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseOrderItem" DROP CONSTRAINT "PurchaseOrderItem_productId_fkey";

-- DropTable
DROP TABLE "Apartment";

-- DropTable
DROP TABLE "ApartmentAssignment";

-- DropTable
DROP TABLE "Supplier";

-- DropTable
DROP TABLE "Product";

-- DropTable
DROP TABLE "StockLevel";

-- DropTable
DROP TABLE "StockMovement";

-- DropTable
DROP TABLE "PurchaseOrder";

-- DropTable
DROP TABLE "PurchaseOrderItem";

-- CreateTable
CREATE TABLE "ProfitPlan" (
    "id" TEXT NOT NULL,
    "centerId" TEXT NOT NULL,
    "projectedSales" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "accommodation" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "car" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "petrol" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfitPlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProfitPlan_centerId_key" ON "ProfitPlan"("centerId");

-- AddForeignKey
ALTER TABLE "ProfitPlan" ADD CONSTRAINT "ProfitPlan_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "ShoppingCenter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

