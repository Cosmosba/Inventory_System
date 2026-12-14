-- AlterEnum
ALTER TYPE "ImportBatchStatus" ADD VALUE 'PENDING_RETRY';

-- AlterTable
ALTER TABLE "import_batches" ADD COLUMN     "executionAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "executionError" TEXT,
ADD COLUMN     "leaseExpiresAt" TIMESTAMPTZ,
ADD COLUMN     "leaseToken" UUID;
