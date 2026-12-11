import crypto from "node:crypto";
import { createLogger, sanitizeLogValue } from "@/lib/logger";

export interface ErrorCaptureContext {
  source: string;
  route?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  requestId?: string;
  userId?: string;
  routeType?: string;
  routerKind?: string;
  extra?: Record<string, unknown>;
}

export interface CapturedErrorEvent {
  id: string;
  timestamp: string;
  source: string;
  name: string;
  message: string;
  digest?: string;
  route?: string;
  method?: string;
  statusCode?: number;
  requestId?: string;
  stackPreview?: string;
}

export interface MonitoringSummary {
  startedAt: string;
  uptimeSeconds: number;
  totalErrors: number;
  recentErrorsCount: number;
  logLevel: string;
  webhookConfigured: boolean;
  recentErrors: Array<Omit<CapturedErrorEvent, "stackPreview">>;
}

const MAX_RETAINED_ERRORS = 100;
const monitorLogger = createLogger("monitoring");

interface MonitoringStore {
  startedAtMs: number;
  totalErrors: number;
  recent: CapturedErrorEvent[];
}

const globalForMonitoring = globalThis as unknown as {
  __studylensMonitoring?: MonitoringStore;
};

function getStore(): MonitoringStore {
  if (!globalForMonitoring.__studylensMonitoring) {
    globalForMonitoring.__studylensMonitoring = {
      startedAtMs: Date.now(),
      totalErrors: 0,
      recent: [],
    };
  }
  return globalForMonitoring.__studylensMonitoring;
}

function normalizeError(err: unknown): {
  name: string;
  message: string;
  digest?: string;
  stackPreview?: string;
} {
  if (err instanceof Error) {
    const digest =
      "digest" in err && typeof (err as { digest?: unknown }).digest === "string"
        ? (err as { digest: string }).digest
        : undefined;
    return {
      name: err.name || "Error",
      message: err.message || "Unknown error",
      digest,
      stackPreview: err.stack ? err.stack.split("\n").slice(0, 6).join("\n") : undefined,
    };
  }

  if (typeof err === "object" && err !== null) {
    const record = err as Record<string, unknown>;
    return {
      name: typeof record.name === "string" ? record.name : "NonErrorObject",
      message: typeof record.message === "string" ? record.message : JSON.stringify(record),
      digest: typeof record.digest === "string" ? record.digest : undefined,
    };
  }

  return {
    name: "UnknownError",
    message: String(err),
  };
}

async function forwardToErrorWebhook(
  event: CapturedErrorEvent,
  context: ErrorCaptureContext
): Promise<void> {
  const webhookUrl = process.env.ERROR_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  try {
    const parsed = new URL(webhookUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      await fetch(parsed.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          service: "studylens",
          env: process.env.NODE_ENV ?? "development",
          text: `[StudyLens ${event.source}] ${event.name}: ${event.message}${
            event.route ? ` (${event.method ?? "REQ"} ${event.route})` : ""
          }`,
          event,
          context: sanitizeLogValue(context),
        }),
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (webhookErr) {
    monitorLogger.warn("error_webhook_failed", {
      error: webhookErr instanceof Error ? webhookErr.message : String(webhookErr),
    });
  }
}

/**
 * Records a server or client error into the structured log stream, updates the
 * in-memory monitoring buffer, and optionally dispatches an alert webhook.
 */
export function captureServerError(
  error: unknown,
  context: ErrorCaptureContext
): CapturedErrorEvent {
  const store = getStore();
  const normalized = normalizeError(error);

  const event: CapturedErrorEvent = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    source: context.source,
    name: normalized.name,
    message: normalized.message.slice(0, 500),
    ...(normalized.digest ? { digest: normalized.digest } : {}),
    ...(context.route ? { route: context.route } : {}),
    ...(context.method ? { method: context.method } : {}),
    ...(context.statusCode ? { statusCode: context.statusCode } : {}),
    ...(context.requestId ? { requestId: context.requestId } : {}),
    ...(normalized.stackPreview ? { stackPreview: normalized.stackPreview } : {}),
  };

  store.totalErrors += 1;
  store.recent.unshift(event);
  if (store.recent.length > MAX_RETAINED_ERRORS) {
    store.recent.length = MAX_RETAINED_ERRORS;
  }

  monitorLogger.error("captured_error", {
    errorId: event.id,
    source: event.source,
    name: event.name,
    message: event.message,
    digest: event.digest,
    route: event.route ?? context.path,
    method: event.method,
    statusCode: event.statusCode,
    requestId: event.requestId,
    routeType: context.routeType,
    routerKind: context.routerKind,
    stack: event.stackPreview,
    ...(context.extra ? { extra: context.extra } : {}),
  });

  // Fire-and-forget webhook forwarding (never blocks API responses)
  void forwardToErrorWebhook(event, context);

  return event;
}

export function getMonitoringSummary(limit = 5): MonitoringSummary {
  const store = getStore();
  return {
    startedAt: new Date(store.startedAtMs).toISOString(),
    uptimeSeconds: Math.max(0, Math.floor((Date.now() - store.startedAtMs) / 1000)),
    totalErrors: store.totalErrors,
    recentErrorsCount: store.recent.length,
    logLevel:
      process.env.LOG_LEVEL?.trim().toLowerCase() ||
      (process.env.NODE_ENV === "production" ? "info" : "debug"),
    webhookConfigured: Boolean(process.env.ERROR_WEBHOOK_URL?.trim()),
    recentErrors: store.recent.slice(0, Math.max(0, limit)).map((item) => ({
      id: item.id,
      timestamp: item.timestamp,
      source: item.source,
      name: item.name,
      message: item.message,
      ...(item.digest ? { digest: item.digest } : {}),
      ...(item.route ? { route: item.route } : {}),
      ...(item.method ? { method: item.method } : {}),
      ...(item.statusCode ? { statusCode: item.statusCode } : {}),
      ...(item.requestId ? { requestId: item.requestId } : {}),
    })),
  };
}

export function resetMonitoringStore(): void {
  globalForMonitoring.__studylensMonitoring = {
    startedAtMs: Date.now(),
    totalErrors: 0,
    recent: [],
  };
}
