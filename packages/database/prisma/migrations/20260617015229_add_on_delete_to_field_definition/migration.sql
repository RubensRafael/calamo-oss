-- CreateEnum
CREATE TYPE "OnDeleteBehavior" AS ENUM ('RESTRICT', 'SET_NULL', 'CASCADE');

-- AlterTable
ALTER TABLE "FieldDefinition" ADD COLUMN     "onDelete" "OnDeleteBehavior" NOT NULL DEFAULT 'RESTRICT';
