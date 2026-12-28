/*
  Warnings:

  - You are about to drop the column `scopeGroupId` on the `EndUserToken` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "EndUserToken" DROP CONSTRAINT "EndUserToken_scopeGroupId_fkey";

-- AlterTable
ALTER TABLE "EndUserToken" DROP COLUMN "scopeGroupId",
ADD COLUMN     "scopeGroupSlugs" TEXT[];
