-- CreateEnum
CREATE TYPE "StripeSubscriptionStatus" AS ENUM ('active', 'past_due', 'canceled', 'incomplete', 'incomplete_expired', 'unpaid');

-- AlterTable
ALTER TABLE "Team"
ADD COLUMN "stripeCustomerId" TEXT,
ADD COLUMN "stripeSubscriptionId" TEXT,
ADD COLUMN "stripeSubscriptionStatus" "StripeSubscriptionStatus";