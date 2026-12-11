-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT,
    "email" TEXT NOT NULL,
    "emailVerified" DATETIME,
    "image" TEXT,
    "passwordHash" TEXT,
    "preferredModel" TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
    "defaultReadingLevel" TEXT NOT NULL DEFAULT 'STANDARD',
    "privacyAcknowledgedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,
    CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" DATETIME NOT NULL,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AutomationRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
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
    CONSTRAINT "AutomationRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AutomationRun_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AutomationRun" ("category", "createdAt", "documentId", "documentTitle", "documentType", "durationMs", "errorMessage", "filename", "filesWrittenJson", "googleSheetsStatus", "id", "localFilesStatus", "outputDir", "rowSummaryJson", "spreadsheetStatus", "status", "triggeredBy") SELECT "category", "createdAt", "documentId", "documentTitle", "documentType", "durationMs", "errorMessage", "filename", "filesWrittenJson", "googleSheetsStatus", "id", "localFilesStatus", "outputDir", "rowSummaryJson", "spreadsheetStatus", "status", "triggeredBy" FROM "AutomationRun";
DROP TABLE "AutomationRun";
ALTER TABLE "new_AutomationRun" RENAME TO "AutomationRun";
CREATE INDEX "AutomationRun_createdAt_idx" ON "AutomationRun"("createdAt");
CREATE INDEX "AutomationRun_documentId_createdAt_idx" ON "AutomationRun"("documentId", "createdAt");
CREATE TABLE "new_Collection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT '#2B5B6C',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Collection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Collection" ("color", "createdAt", "description", "id", "name", "updatedAt") SELECT "color", "createdAt", "description", "id", "name", "updatedAt" FROM "Collection";
DROP TABLE "Collection";
ALTER TABLE "new_Collection" RENAME TO "Collection";
CREATE INDEX "Collection_name_idx" ON "Collection"("name");
CREATE INDEX "Collection_userId_idx" ON "Collection"("userId");
CREATE TABLE "new_Document" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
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
    CONSTRAINT "Document_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Document_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Document" ("collectionId", "createdAt", "diagnosticsJson", "errorMessage", "id", "manualNotes", "metadataJson", "mimeType", "originalFilename", "pageCount", "qualityRating", "requiresVisionOcr", "scanQuality", "sizeBytes", "status", "storagePath", "tagsJson", "title", "type", "updatedAt") SELECT "collectionId", "createdAt", "diagnosticsJson", "errorMessage", "id", "manualNotes", "metadataJson", "mimeType", "originalFilename", "pageCount", "qualityRating", "requiresVisionOcr", "scanQuality", "sizeBytes", "status", "storagePath", "tagsJson", "title", "type", "updatedAt" FROM "Document";
DROP TABLE "Document";
ALTER TABLE "new_Document" RENAME TO "Document";
CREATE INDEX "Document_collectionId_status_createdAt_idx" ON "Document"("collectionId", "status", "createdAt");
CREATE INDEX "Document_status_createdAt_idx" ON "Document"("status", "createdAt");
CREATE INDEX "Document_userId_createdAt_idx" ON "Document"("userId", "createdAt");
CREATE TABLE "new_PromptLabRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "documentId" TEXT NOT NULL,
    "promptSlug" TEXT NOT NULL,
    "promptVersion" INTEGER NOT NULL,
    "promptVersionTag" TEXT NOT NULL,
    "customPromptText" TEXT,
    "modelId" TEXT NOT NULL,
    "providerName" TEXT NOT NULL DEFAULT 'Gemini',
    "routePath" TEXT NOT NULL DEFAULT 'text',
    "mode" TEXT NOT NULL DEFAULT 'live',
    "outputJson" TEXT NOT NULL,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "completenessScore" INTEGER NOT NULL DEFAULT 0,
    "userRating" INTEGER,
    "errorMessage" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PromptLabRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PromptLabRun_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_PromptLabRun" ("completenessScore", "createdAt", "customPromptText", "documentId", "errorMessage", "id", "latencyMs", "mode", "modelId", "outputJson", "outputTokens", "promptSlug", "promptTokens", "promptVersion", "promptVersionTag", "providerName", "routePath", "totalTokens", "userRating") SELECT "completenessScore", "createdAt", "customPromptText", "documentId", "errorMessage", "id", "latencyMs", "mode", "modelId", "outputJson", "outputTokens", "promptSlug", "promptTokens", "promptVersion", "promptVersionTag", "providerName", "routePath", "totalTokens", "userRating" FROM "PromptLabRun";
DROP TABLE "PromptLabRun";
ALTER TABLE "new_PromptLabRun" RENAME TO "PromptLabRun";
CREATE INDEX "PromptLabRun_documentId_createdAt_idx" ON "PromptLabRun"("documentId", "createdAt");
CREATE INDEX "PromptLabRun_promptSlug_createdAt_idx" ON "PromptLabRun"("promptSlug", "createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_token_key" ON "VerificationToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_identifier_token_key" ON "VerificationToken"("identifier", "token");

