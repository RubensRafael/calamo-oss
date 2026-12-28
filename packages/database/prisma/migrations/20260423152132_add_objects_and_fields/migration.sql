-- CreateEnum
CREATE TYPE "FieldType" AS ENUM ('TEXT', 'NUMBER', 'UUID');

-- CreateTable
CREATE TABLE "ObjectDefinition" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pluralName" TEXT NOT NULL,
    "singularLabel" TEXT NOT NULL,
    "pluralLabel" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ObjectDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FieldDefinition" (
    "id" TEXT NOT NULL,
    "objectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "type" "FieldType" NOT NULL,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "isUpdatable" BOOLEAN NOT NULL DEFAULT true,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "isNullable" BOOLEAN NOT NULL DEFAULT false,
    "numberDisplayPrecision" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FieldDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ObjectDefinition_projectId_idx" ON "ObjectDefinition"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "ObjectDefinition_projectId_name_key" ON "ObjectDefinition"("projectId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ObjectDefinition_projectId_pluralName_key" ON "ObjectDefinition"("projectId", "pluralName");

-- CreateIndex
CREATE INDEX "FieldDefinition_objectId_idx" ON "FieldDefinition"("objectId");

-- CreateIndex
CREATE UNIQUE INDEX "FieldDefinition_objectId_name_key" ON "FieldDefinition"("objectId", "name");

-- AddForeignKey
ALTER TABLE "ObjectDefinition" ADD CONSTRAINT "ObjectDefinition_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldDefinition" ADD CONSTRAINT "FieldDefinition_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "ObjectDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
