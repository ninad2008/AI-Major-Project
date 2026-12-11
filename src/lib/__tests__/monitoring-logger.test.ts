import { afterEach, describe, expect, it } from "vitest";
import { createLogger, sanitizeLogValue, type StructuredLogEntry } from "@/lib/logger";
import { captureServerError, getMonitoringSummary, resetMonitoringStore } from "@/lib/monitoring";

describe("structured logger & error monitoring", () => {
  afterEach(() => {
    resetMonitoringStore();
    delete process.env.LOG_LEVEL;
  });

  it("redacts sensitive keys recursively and handles circular references", () => {
    const circular: Record<string, unknown> = {
      ok: true,
      passwordHash: "scrypt$secret",
      totalTokens: 1240,
      sessionToken: "sess-abc",
      nested: {
        apiKey: "AIzaSySuperSecret",
        authorization: "Bearer xyz",
        safeField: "visible",
      },
    };
    circular.self = circular;

    const sanitized = sanitizeLogValue(circular) as Record<string, unknown>;
    expect(sanitized.ok).toBe(true);
    expect(sanitized.passwordHash).toBe("[REDACTED]");
    expect(sanitized.sessionToken).toBe("[REDACTED]");
    expect(sanitized.totalTokens).toBe(1240);
    expect(sanitized.self).toBe("[circular]");
    expect((sanitized.nested as Record<string, unknown>).apiKey).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).authorization).toBe("[REDACTED]");
    expect((sanitized.nested as Record<string, unknown>).safeField).toBe("visible");
  });

  it("respects LOG_LEVEL threshold and emits structured entries", () => {
    process.env.LOG_LEVEL = "warn";
    const entries: StructuredLogEntry[] = [];
    const log = createLogger("test-scope", (e) => entries.push(e));

    log.debug("ignored_debug");
    log.info("ignored_info");
    log.warn("kept_warn", { token: "secret-123", count: 3 }, "Warning happened");
    log.error("kept_error", { code: "E_TEST" });

    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      service: "studylens",
      scope: "test-scope",
      level: "warn",
      event: "kept_warn",
      message: "Warning happened",
      context: { token: "[REDACTED]", count: 3 },
    });
    expect(entries[1].level).toBe("error");
  });

  it("captures server errors into the monitoring ring buffer and exposes summary", () => {
    resetMonitoringStore();
    const err = new Error("Database busy");
    const event = captureServerError(err, {
      source: "api:errorResponse",
      route: "/api/documents",
      method: "POST",
      statusCode: 500,
      requestId: "req-42",
    });

    expect(event.id).toBeTruthy();
    expect(event.name).toBe("Error");
    expect(event.message).toBe("Database busy");

    const summary = getMonitoringSummary(5);
    expect(summary.totalErrors).toBe(1);
    expect(summary.recentErrorsCount).toBe(1);
    expect(summary.recentErrors[0]).toMatchObject({
      id: event.id,
      source: "api:errorResponse",
      route: "/api/documents",
      method: "POST",
      statusCode: 500,
      requestId: "req-42",
    });
  });
});
