-- CreateTable
CREATE TABLE "AutomationSettings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "autoCategoriseByCourse" BOOLEAN NOT NULL DEFAULT true,
    "defaultCategory" TEXT NOT NULL DEFAULT 'General-Studies',
    "saveLocalOutputs" BOOLEAN NOT NULL DEFAULT true,
    "updateMasterSpreadsheet" BOOLEAN NOT NULL DEFAULT true,
    "syncGoogleSheets" BOOLEAN NOT NULL DEFAULT false,
    "googleSheetTabName" TEXT NOT NULL DEFAULT 'StudyLens Log',
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "AutomationRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT,
    "documentTitle" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "outputDir" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUCCEEDED',
    "localFilesStatus" TEXT NOT NULL DEFAULT 'SKIPPED',
    "spreadsheetStatus" TEXT NOT NULL DEFAULT 'SKIPPED',
    "googleSheetsStatus" TEXT NOT NULL DEFAULT 'SKIPPED',
    "filesWrittenJson" TEXT NOT NULL DEFAULT '[]',
    "rowSummaryJson" TEXT,
    "triggeredBy" TEXT NOT NULL DEFAULT 'pipeline',
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AutomationRun_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AutomationRun_createdAt_idx" ON "AutomationRun"("createdAt");

-- CreateIndex
CREATE INDEX "AutomationRun_documentId_createdAt_idx" ON "AutomationRun"("documentId", "createdAt");

