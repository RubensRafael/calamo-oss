/*
  Warnings:

  - You are about to drop the column `stripeSubscriptionStatus` on the `Team` table. All the data in the column will be lost.
  - Added the required column `subscriptionStatus` to the `Team` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('BILLING_AND_TRIAL_UNSET', 'TRIALING', 'TRIAL_EXPIRED', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'INCOMPLETE', 'INCOMPLETE_EXPIRED', 'UNPAID');

-- AlterTable
ALTER TABLE "Team" DROP COLUMN "stripeSubscriptionStatus",
ADD COLUMN     "subscriptionStatus" "SubscriptionStatus" NOT NULL;

-- DropEnum
DROP TYPE "StripeSubscriptionStatus";
