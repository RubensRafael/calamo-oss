-- AlterEnum
ALTER TYPE "FieldType" ADD VALUE 'PASSWORD';

-- AlterTable
ALTER TABLE "FieldDefinition" ADD COLUMN     "isAuthTokenMetadata" BOOLEAN NOT NULL DEFAULT false;
