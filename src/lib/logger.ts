export type LogLevel = "debug" | "info" | "warn" | "error";

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  service: string;
  env: string;
  scope: string;
  event: string;
  message?: string;
  context?: Record<string, unknown>;
}

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /(password|secret|apikey|api_key|authorization|cookie|private_key|service_account|credential|^(?:auth|access|refresh|session|csrf|id|bearer)?_?token$)/i;

function resolveLogLevel(): LogLevel {
  const raw = process.env.LOG_LEVEL?.trim().toLowerCase();
  if (raw === "debug" || raw === "info" || raw === "warn" || raw === "error") {
    return raw;
  }
  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

function resolveLogFormat(): "json" | "pretty" {
  const raw = process.env.LOG_FORMAT?.trim().toLowerCase();
  if (raw === "pretty" || raw === "json") {
    return raw;
  }
  return process.env.NODE_ENV === "production" ? "json" : "pretty";
}

/**
 * Recursively redacts secrets, tokens, passwords, and serializes Error objects
 * safely so structured logs never leak credentials or crash on circular refs.
 */
export function sanitizeLogValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.length > 1500 ? `${value.slice(0, 1500)}…[truncated]` : value;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    const digest =
      "digest" in value && typeof (value as { digest?: unknown }).digest === "string"
        ? (value as { digest: string }).digest
        : undefined;
    return {
      name: value.name,
      message: value.message,
      ...(digest ? { digest } : {}),
      ...(value.stack ? { stack: value.stack.split("\n").slice(0, 8).join("\n") } : {}),
    };
  }
  if (depth >= 4) return "[max-depth]";
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeLogValue(item, depth + 1, seen));
  }
  if (typeof value === "object") {
    if (seen.has(value)) return "[circular]";
    seen.add(value);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeLogValue(v, depth + 1, seen);
      }
    }
    return out;
  }
  return String(value);
}

export type LogSink = (entry: StructuredLogEntry) => void;

function defaultLogSink(entry: StructuredLogEntry): void {
  const format = resolveLogFormat();
  const payload =
    format === "pretty"
      ? `[${entry.timestamp}] ${entry.level.toUpperCase()} (${entry.scope}) ${entry.event}${
          entry.message ? ` — ${entry.message}` : ""
        }${entry.context && Object.keys(entry.context).length > 0 ? ` ${JSON.stringify(entry.context)}` : ""}`
      : JSON.stringify(entry);

  switch (entry.level) {
    case "debug":
      console.debug(payload);
      break;
    case "info":
      console.info(payload);
      break;
    case "warn":
      console.warn(payload);
      break;
    case "error":
      console.error(payload);
      break;
  }
}

export interface ScopedLogger {
  debug: (event: string, context?: Record<string, unknown>, message?: string) => void;
  info: (event: string, context?: Record<string, unknown>, message?: string) => void;
  warn: (event: string, context?: Record<string, unknown>, message?: string) => void;
  error: (event: string, context?: Record<string, unknown>, message?: string) => void;
}

export function createLogger(scope: string, customSink?: LogSink): ScopedLogger {
  const emit = (
    level: LogLevel,
    event: string,
    context?: Record<string, unknown>,
    message?: string
  ) => {
    const threshold = resolveLogLevel();
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[threshold]) {
      return;
    }

    const sanitizedContext = context
      ? (sanitizeLogValue(context) as Record<string, unknown>)
      : undefined;

    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      service: "studylens",
      env: process.env.NODE_ENV ?? "development",
      scope,
      event,
      ...(message ? { message } : {}),
      ...(sanitizedContext && Object.keys(sanitizedContext).length > 0
        ? { context: sanitizedContext }
        : {}),
    };

    const sink = customSink ?? defaultLogSink;
    sink(entry);
  };

  return {
    debug: (event, context, message) => emit("debug", event, context, message),
    info: (event, context, message) => emit("info", event, context, message),
    warn: (event, context, message) => emit("warn", event, context, message),
    error: (event, context, message) => emit("error", event, context, message),
  };
}

export const logger = createLogger("app");
