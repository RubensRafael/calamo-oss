-- CreateTable
CREATE TABLE "ActionDefinition" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "steps" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActionDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActionDefinition_projectId_idx" ON "ActionDefinition"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "ActionDefinition_projectId_name_key" ON "ActionDefinition"("projectId", "name");

-- AddForeignKey
ALTER TABLE "ActionDefinition" ADD CONSTRAINT "ActionDefinition_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
