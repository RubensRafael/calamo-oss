-- CreateEnum
CREATE TYPE "PlanTier" AS ENUM ('BASE', 'PRO');

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "plan" "PlanTier" NOT NULL DEFAULT 'BASE';
