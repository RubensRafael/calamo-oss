-- CreateEnum
CREATE TYPE "TeamMigrationStatus" AS ENUM ('IDLE', 'MIGRATING', 'STUCK');

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "migrating" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "migrationStatus" "TeamMigrationStatus" NOT NULL DEFAULT 'IDLE',
ADD COLUMN     "neonDatabaseId" TEXT,
ADD COLUMN     "neonDatabaseUrl" TEXT;
