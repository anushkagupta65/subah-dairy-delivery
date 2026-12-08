/*
  Warnings:

  - Added the required column `deviceClockAtIssue` to the `rider_shifts` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "rider_shifts" ADD COLUMN     "deviceClockAtIssue" TIMESTAMPTZ(3) NOT NULL;
