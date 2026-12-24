/*
  Warnings:

  - A unique constraint covering the columns `[phone]` on the table `workers` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "workers_phone_key" ON "workers"("phone");
