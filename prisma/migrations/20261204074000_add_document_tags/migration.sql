-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Document" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storagePath" TEXT NOT NULL,
    "pageCount" INTEGER NOT NULL DEFAULT 1,
    "requiresVisionOcr" BOOLEAN NOT NULL DEFAULT false,
    "scanQuality" TEXT,
    "qualityRating" TEXT,
    "diagnosticsJson" TEXT,
    "manualNotes" TEXT,
    "metadataJson" TEXT,
    "tagsJson" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "errorMessage" TEXT,
    "collectionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Document_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Document" ("collectionId", "createdAt", "diagnosticsJson", "errorMessage", "id", "manualNotes", "metadataJson", "mimeType", "originalFilename", "pageCount", "qualityRating", "requiresVisionOcr", "scanQuality", "sizeBytes", "status", "storagePath", "title", "type", "updatedAt") SELECT "collectionId", "createdAt", "diagnosticsJson", "errorMessage", "id", "manualNotes", "metadataJson", "mimeType", "originalFilename", "pageCount", "qualityRating", "requiresVisionOcr", "scanQuality", "sizeBytes", "status", "storagePath", "title", "type", "updatedAt" FROM "Document";
DROP TABLE "Document";
ALTER TABLE "new_Document" RENAME TO "Document";
CREATE INDEX "Document_collectionId_status_createdAt_idx" ON "Document"("collectionId", "status", "createdAt");
CREATE INDEX "Document_status_createdAt_idx" ON "Document"("status", "createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

