/*
  Warnings:

  - Added the required column `source` to the `EndUserToken` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "EndUserToken" ADD COLUMN     "source" TEXT NOT NULL;
