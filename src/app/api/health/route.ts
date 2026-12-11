import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerEnv, isGeminiConfigured } from "@/lib/env";
import { getAiService, getRecentAiCallMetrics } from "@/lib/ai";
import { errorResponse, okResponse } from "@/lib/errors";
import { getMonitoringSummary } from "@/lib/monitoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const forceRefresh = searchParams.get("refresh") === "true";

    const env = getServerEnv();
    const aiService = getAiService();

    const [[documentCount, collectionCount], aiHealth] = await Promise.all([
      Promise.all([prisma.document.count(), prisma.collection.count()]),
      aiService.checkConnection({ forceRefresh }),
    ]);

    const recentCalls = getRecentAiCallMetrics(5);
    const monitoring = getMonitoringSummary(5);
    const overallStatus = aiHealth.ok ? "healthy" : "degraded";

    return okResponse({
      status: overallStatus,
      version: process.env.npm_package_version ?? "0.1.0",
      database: "connected",
      geminiConfigured: isGeminiConfigured(),
      geminiModel: env.GEMINI_MODEL,
      mockMode: env.AI_MOCK_MODE,
      maxUploadSizeMb: env.MAX_UPLOAD_SIZE_MB,
      ai: {
        ok: aiHealth.ok,
        mode: aiHealth.mode,
        configured: aiHealth.configured,
        model: aiHealth.model,
        latencyMs: aiHealth.latencyMs,
        message: aiHealth.message,
        ...(aiHealth.errorCode ? { errorCode: aiHealth.errorCode } : {}),
        checkedAt: aiHealth.checkedAt,
        timeoutMs: env.AI_TIMEOUT_MS,
        maxRetries: env.AI_MAX_RETRIES,
        recentCallCount: recentCalls.length,
      },
      monitoring: {
        startedAt: monitoring.startedAt,
        uptimeSeconds: monitoring.uptimeSeconds,
        totalErrors: monitoring.totalErrors,
        recentErrorsCount: monitoring.recentErrorsCount,
        logLevel: monitoring.logLevel,
        webhookConfigured: monitoring.webhookConfigured,
      },
      counts: {
        documents: documentCount,
        collections: collectionCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return errorResponse(error, { route: "/api/health", method: "GET" });
  }
}
