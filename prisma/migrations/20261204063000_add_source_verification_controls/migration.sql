-- AlterTable
ALTER TABLE "Citation" ADD COLUMN "itemKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Citation_documentId_itemKey_key" ON "Citation"("documentId", "itemKey");

