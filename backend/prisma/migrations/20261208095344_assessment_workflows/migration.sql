-- CreateEnum
CREATE TYPE "OfferEligibility" AS ENUM ('ALL_CUSTOMERS', 'NEW_CUSTOMERS');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DeliveryFailureReason" ADD VALUE 'GATE_LOCKED';
ALTER TYPE "DeliveryFailureReason" ADD VALUE 'MISSED_DELIVERY_WINDOW';

-- AlterEnum
ALTER TYPE "DeliveryProofType" ADD VALUE 'GPS';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OfferType" ADD VALUE 'RECHARGE_BONUS';
ALTER TYPE "OfferType" ADD VALUE 'INTRO_PRICE';

-- AlterTable
ALTER TABLE "delivery_proofs" ADD COLUMN     "photoData" BYTEA,
ADD COLUMN     "photoMime" VARCHAR(40);

-- AlterTable
ALTER TABLE "offers" ADD COLUMN     "eligibility" "OfferEligibility" NOT NULL DEFAULT 'ALL_CUSTOMERS',
ADD COLUMN     "productCategory" VARCHAR(60);

-- AlterTable
ALTER TABLE "rewards" ADD COLUMN     "walletCredit" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "routes" ADD COLUMN     "defaultRiderId" UUID;

-- CreateTable
CREATE TABLE "rider_shifts" (
    "id" UUID NOT NULL,
    "riderId" UUID NOT NULL,
    "deliveryDate" DATE NOT NULL,
    "issuedAt" TIMESTAMPTZ(3) NOT NULL,
    "windowEndsAt" TIMESTAMPTZ(3) NOT NULL,
    "syncDeadline" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rider_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_manifests" (
    "id" UUID NOT NULL,
    "deliveryDate" DATE NOT NULL,
    "frozenAt" TIMESTAMPTZ(3) NOT NULL,
    "lockoutAppliedAt" TIMESTAMPTZ(3),

    CONSTRAINT "delivery_manifests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rider_shifts_riderId_deliveryDate_idx" ON "rider_shifts"("riderId", "deliveryDate");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_manifests_deliveryDate_key" ON "delivery_manifests"("deliveryDate");

-- AddForeignKey
ALTER TABLE "routes" ADD CONSTRAINT "routes_defaultRiderId_fkey" FOREIGN KEY ("defaultRiderId") REFERENCES "rider_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_shifts" ADD CONSTRAINT "rider_shifts_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "rider_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
