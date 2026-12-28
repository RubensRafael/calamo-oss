/*
  Warnings:

  - You are about to drop the column `isPublic` on the `ActionDefinition` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "HttpMethod" AS ENUM ('GET', 'POST', 'PATCH', 'DELETE');

-- CreateEnum
CREATE TYPE "ActionType" AS ENUM ('function', 'route');

-- AlterTable
ALTER TABLE "ActionDefinition" DROP COLUMN "isPublic",
ADD COLUMN     "method" "HttpMethod",
ADD COLUMN     "path" TEXT,
ADD COLUMN     "type" "ActionType" NOT NULL DEFAULT 'function';
