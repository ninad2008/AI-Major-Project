-- CreateTable
CREATE TABLE "TestCase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "sampleFilename" TEXT NOT NULL,
    "samplePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "expectedRoute" TEXT NOT NULL DEFAULT 'text',
    "expectedQuality" TEXT NOT NULL DEFAULT 'READABLE',
    "groundTruthFactsJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "TestCaseRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "testCaseId" TEXT NOT NULL,
    "documentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PASSED',
    "mode" TEXT NOT NULL DEFAULT 'live',
    "actualRoute" TEXT NOT NULL DEFAULT 'text',
    "actualQuality" TEXT,
    "accuracyScore" INTEGER NOT NULL DEFAULT 0,
    "passedFacts" INTEGER NOT NULL DEFAULT 0,
    "totalFacts" INTEGER NOT NULL DEFAULT 0,
    "hallucinationCount" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "factResultsJson" TEXT NOT NULL,
    "hallucinationsJson" TEXT NOT NULL,
    "diagnosticsJson" TEXT,
    "errorMessage" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TestCaseRun_testCaseId_fkey" FOREIGN KEY ("testCaseId") REFERENCES "TestCase" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TestCaseRun_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "TestCase_slug_key" ON "TestCase"("slug");

-- CreateIndex
CREATE INDEX "TestCase_orderIndex_idx" ON "TestCase"("orderIndex");

-- CreateIndex
CREATE INDEX "TestCaseRun_testCaseId_createdAt_idx" ON "TestCaseRun"("testCaseId", "createdAt");

