-- CreateEnum
CREATE TYPE "RunSource" AS ENUM ('DASHBOARD', 'API', 'END_USER', 'MCP', 'INTERNAL');

-- CreateEnum
CREATE TYPE "RunEnv" AS ENUM ('STAGING', 'PROD');

-- CreateTable
CREATE TABLE "UsageEvent" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "source" "RunSource" NOT NULL,
    "env" "RunEnv" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UsageEvent_projectId_occurredAt_idx" ON "UsageEvent"("projectId", "occurredAt");

-- CreateIndex
CREATE INDEX "UsageEvent_teamId_occurredAt_idx" ON "UsageEvent"("teamId", "occurredAt");
