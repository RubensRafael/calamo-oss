/*
  Warnings:

  - A unique constraint covering the columns `[publishedVersionId]` on the table `ActionDefinition` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "ActionDefinition" ADD COLUMN     "publishedVersionId" TEXT;

-- CreateTable
CREATE TABLE "ActionVersion" (
    "id" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "steps" JSONB NOT NULL,
    "inputs" JSONB NOT NULL,
    "publishedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActionVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActionVersion_actionId_idx" ON "ActionVersion"("actionId");

-- CreateIndex
CREATE UNIQUE INDEX "ActionDefinition_publishedVersionId_key" ON "ActionDefinition"("publishedVersionId");

-- AddForeignKey
ALTER TABLE "ActionDefinition" ADD CONSTRAINT "ActionDefinition_publishedVersionId_fkey" FOREIGN KEY ("publishedVersionId") REFERENCES "ActionVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionVersion" ADD CONSTRAINT "ActionVersion_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "ActionDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
