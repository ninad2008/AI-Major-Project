-- CreateTable
CREATE TABLE "Collection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT '#2B5B6C',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storagePath" TEXT NOT NULL,
    "pageCount" INTEGER NOT NULL DEFAULT 1,
    "scanQuality" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "errorMessage" TEXT,
    "collectionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Document_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SourceUnit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "unitIndex" INTEGER NOT NULL,
    "unitLabel" TEXT NOT NULL,
    "textContent" TEXT NOT NULL,
    "htmlContent" TEXT,
    "metadataJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SourceUnit_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AnalysisRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "modelUsed" TEXT NOT NULL,
    "explanationLevel" TEXT NOT NULL DEFAULT 'STANDARD',
    "executiveSummary" TEXT NOT NULL,
    "readingTimeMinutes" INTEGER NOT NULL DEFAULT 1,
    "difficulty" TEXT NOT NULL DEFAULT 'Intermediate',
    "topicsJson" TEXT NOT NULL DEFAULT '[]',
    "scanNotes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnalysisRun_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ExtractedItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "analysisRunId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "simplifiedAnalogy" TEXT,
    "importance" INTEGER NOT NULL DEFAULT 2,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "metadataJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExtractedItem_analysisRunId_fkey" FOREIGN KEY ("analysisRunId") REFERENCES "AnalysisRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ExtractedTable" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "analysisRunId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "caption" TEXT,
    "headersJson" TEXT NOT NULL,
    "rowsJson" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExtractedTable_analysisRunId_fkey" FOREIGN KEY ("analysisRunId") REFERENCES "AnalysisRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Citation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "sourceUnitId" TEXT,
    "extractedItemId" TEXT,
    "extractedTableId" TEXT,
    "chatMessageId" TEXT,
    "pageNumber" INTEGER NOT NULL DEFAULT 1,
    "anchorId" TEXT,
    "quote" TEXT NOT NULL,
    "boundingBoxJson" TEXT,
    "confidence" TEXT NOT NULL DEFAULT 'HIGH',
    "verificationStatus" TEXT NOT NULL DEFAULT 'UNREVIEWED',
    "userNote" TEXT,
    "verifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Citation_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Citation_sourceUnitId_fkey" FOREIGN KEY ("sourceUnitId") REFERENCES "SourceUnit" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Citation_extractedItemId_fkey" FOREIGN KEY ("extractedItemId") REFERENCES "ExtractedItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Citation_extractedTableId_fkey" FOREIGN KEY ("extractedTableId") REFERENCES "ExtractedTable" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Citation_chatMessageId_fkey" FOREIGN KEY ("chatMessageId") REFERENCES "ChatMessage" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "notFoundInSource" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatMessage_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Collection_name_idx" ON "Collection"("name");

-- CreateIndex
CREATE INDEX "Document_collectionId_status_createdAt_idx" ON "Document"("collectionId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Document_status_createdAt_idx" ON "Document"("status", "createdAt");

-- CreateIndex
CREATE INDEX "SourceUnit_documentId_unitIndex_idx" ON "SourceUnit"("documentId", "unitIndex");

-- CreateIndex
CREATE UNIQUE INDEX "SourceUnit_documentId_unitIndex_key" ON "SourceUnit"("documentId", "unitIndex");

-- CreateIndex
CREATE INDEX "AnalysisRun_documentId_isActive_idx" ON "AnalysisRun"("documentId", "isActive");

-- CreateIndex
CREATE INDEX "ExtractedItem_analysisRunId_category_orderIndex_idx" ON "ExtractedItem"("analysisRunId", "category", "orderIndex");

-- CreateIndex
CREATE INDEX "ExtractedTable_analysisRunId_orderIndex_idx" ON "ExtractedTable"("analysisRunId", "orderIndex");

-- CreateIndex
CREATE INDEX "Citation_documentId_verificationStatus_idx" ON "Citation"("documentId", "verificationStatus");

-- CreateIndex
CREATE INDEX "Citation_extractedItemId_idx" ON "Citation"("extractedItemId");

-- CreateIndex
CREATE INDEX "Citation_chatMessageId_idx" ON "Citation"("chatMessageId");

-- CreateIndex
CREATE INDEX "ChatMessage_documentId_createdAt_idx" ON "ChatMessage"("documentId", "createdAt");
