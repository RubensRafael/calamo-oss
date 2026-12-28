-- AlterEnum
ALTER TYPE "FieldType" ADD VALUE 'ENUM';

-- AlterTable
ALTER TABLE "FieldDefinition" ADD COLUMN     "enumValues" TEXT[];
