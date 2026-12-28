-- CreateTable
CREATE TABLE "SchemaMigration" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "sql" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rolledBackAt" TIMESTAMP(3),

    CONSTRAINT "SchemaMigration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SchemaMigration_projectId_idx" ON "SchemaMigration"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "SchemaMigration_projectId_seq_key" ON "SchemaMigration"("projectId", "seq");

-- AddForeignKey
ALTER TABLE "SchemaMigration" ADD CONSTRAINT "SchemaMigration_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
