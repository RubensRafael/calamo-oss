/*
  Warnings:

  - You are about to drop the column `migrating` on the `Project` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Project" DROP COLUMN "migrating",
ADD COLUMN     "migrationError" JSONB,
ADD COLUMN     "migrationStatus" "TeamMigrationStatus" NOT NULL DEFAULT 'IDLE';

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "migrationError" JSONB;
