import type { AiCallMetrics } from "@/lib/ai/types";
import { createLogger } from "@/lib/logger";

const MAX_RETAINED_LOGS = 100;
const recentCalls: AiCallMetrics[] = [];
const aiLogger = createLogger("ai");

export type AiLogSink = (entry: AiCallMetrics) => void;

const defaultSink: AiLogSink = (entry) => {
  const payload = {
    callId: entry.callId,
    operation: entry.operation,
    mode: entry.mode,
    route: entry.routePath,
    model: entry.model,
    status: entry.status,
    attempts: entry.attempts,
    latencyMs: entry.latencyMs,
    promptTokens: entry.usage.promptTokens,
    outputTokens: entry.usage.outputTokens,
    totalTokens: entry.usage.totalTokens,
    ...(entry.errorCode ? { errorCode: entry.errorCode } : {}),
  };

  if (entry.status === "error") {
    aiLogger.warn("ai_call_failed", payload);
  } else {
    aiLogger.info("ai_call_completed", payload);
  }
};

export function recordAiCallMetric(entry: AiCallMetrics, customSink?: AiLogSink): void {
  recentCalls.unshift(entry);
  if (recentCalls.length > MAX_RETAINED_LOGS) {
    recentCalls.length = MAX_RETAINED_LOGS;
  }

  const sink = customSink ?? defaultSink;
  sink(entry);
}

export function getRecentAiCallMetrics(limit = 20): AiCallMetrics[] {
  return recentCalls.slice(0, Math.max(0, limit));
}

export function clearRecentAiCallMetrics(): void {
  recentCalls.length = 0;
}
