-- CreateTable
CREATE TABLE "PromptLabRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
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
    CONSTRAINT "PromptLabRun_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssistantProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'gemini',
    "modelId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "isBuiltIn" BOOLEAN NOT NULL DEFAULT false,
    "supportsVision" BOOLEAN NOT NULL DEFAULT true,
    "supportsJsonSchema" BOOLEAN NOT NULL DEFAULT true,
    "contextWindowLabel" TEXT NOT NULL DEFAULT '1M tokens',
    "strengths" TEXT NOT NULL,
    "limitations" TEXT NOT NULL,
    "apiKeyEnvVar" TEXT NOT NULL DEFAULT 'GEMINI_API_KEY',
    "baseUrl" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "PromptLabRun_documentId_createdAt_idx" ON "PromptLabRun"("documentId", "createdAt");

-- CreateIndex
CREATE INDEX "PromptLabRun_promptSlug_createdAt_idx" ON "PromptLabRun"("promptSlug", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantProfile_modelId_key" ON "AssistantProfile"("modelId");

-- CreateIndex
CREATE INDEX "AssistantProfile_enabled_idx" ON "AssistantProfile"("enabled");

