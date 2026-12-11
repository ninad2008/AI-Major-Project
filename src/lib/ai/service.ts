import crypto from "node:crypto";
import {
  AiServiceError,
  type AiCallMetrics,
  type AiExecutionMode,
  type AiGenerateRequest,
  type AiGenerateResult,
  type AiHealthCheckResult,
  type AiProviderTransport,
  type AiRoutePath,
  type AiTokenUsage,
} from "@/lib/ai/types";
import { recordAiCallMetric, type AiLogSink } from "@/lib/ai/logger";
import { createGeminiTransport } from "@/lib/ai/gemini-transport";
import { createMockTransport } from "@/lib/ai/mock-provider";

export interface AiServiceConfig {
  apiKey: string;
  defaultModel: string;
  mockMode: boolean;
  defaultTimeoutMs: number;
  defaultMaxRetries: number;
  baseRetryDelayMs?: number;
  maxRetryDelayMs?: number;
  healthCacheTtlMs?: number;
  /** Optional custom transport (for tests or alternate adapters). */
  transport?: AiProviderTransport;
  /** Optional injectable sleep function (for deterministic backoff tests). */
  sleep?: (ms: number) => Promise<void>;
  /** Optional custom logger sink (for inspecting token/latency logs in tests). */
  logSink?: AiLogSink;
  /** Simulated delay for mock transport (defaults to 40ms). */
  mockDelayMs?: number;
}

const ZERO_USAGE: AiTokenUsage = {
  promptTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function extractHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as { status?: unknown; statusCode?: unknown; code?: unknown };
  if (typeof candidate.status === "number") return candidate.status;
  if (typeof candidate.statusCode === "number") return candidate.statusCode;
  if (typeof candidate.code === "number") return candidate.code;
  return undefined;
}

export function normalizeAiError(error: unknown, timeoutMs: number): AiServiceError {
  if (error instanceof AiServiceError) {
    return error;
  }

  const rawMessage = error instanceof Error ? error.message : String(error ?? "Unknown error");
  const lower = rawMessage.toLowerCase();
  const status = extractHttpStatus(error);
  const errorName = error instanceof Error ? error.name : "";

  if (
    errorName === "AbortError" ||
    lower.includes("aborted") ||
    lower.includes("timed out") ||
    lower.includes("timeout")
  ) {
    const seconds = Math.round(timeoutMs / 1000);
    return new AiServiceError({
      code: "AI_TIMEOUT",
      message: `The AI request timed out after ${seconds}s. Please try again or analyze fewer pages at once.`,
      statusCode: 504,
      retryable: true,
    });
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission denied") ||
    lower.includes("unauthenticated")
  ) {
    return new AiServiceError({
      code: "AI_AUTH_FAILED",
      message:
        "Gemini rejected the configured API key. Verify GEMINI_API_KEY in your server .env file.",
      statusCode: 502,
      retryable: false,
    });
  }

  if (
    status === 429 ||
    lower.includes("rate limit") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota")
  ) {
    return new AiServiceError({
      code: "AI_RATE_LIMITED",
      message: "The Gemini API rate limit was reached. Please wait a moment and try again.",
      statusCode: 429,
      retryable: true,
    });
  }

  if (status === 400 || lower.includes("invalid_argument")) {
    return new AiServiceError({
      code: "AI_INVALID_REQUEST",
      message:
        "The document payload could not be accepted by the AI model. Check the file format or reduce input size.",
      statusCode: 400,
      retryable: false,
      details: rawMessage,
    });
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes("unavailable") ||
    lower.includes("overloaded") ||
    lower.includes("internal error")
  ) {
    return new AiServiceError({
      code: "AI_PROVIDER_ERROR",
      message: "Gemini is experiencing a temporary service issue. Please retry in a few seconds.",
      statusCode: 503,
      retryable: true,
    });
  }

  if (
    lower.includes("fetch failed") ||
    lower.includes("econnreset") ||
    lower.includes("enotfound") ||
    lower.includes("econnrefused") ||
    lower.includes("network")
  ) {
    return new AiServiceError({
      code: "AI_NETWORK_ERROR",
      message:
        "Could not reach the Gemini API due to a network error. Check your internet connection or enable AI_MOCK_MODE=true for offline demos.",
      statusCode: 503,
      retryable: true,
    });
  }

  return new AiServiceError({
    code: "AI_PROVIDER_ERROR",
    message: "The AI service could not complete this request. Please try again.",
    statusCode: 502,
    retryable: false,
    details: rawMessage,
  });
}

export class AiService {
  private readonly config: Required<
    Pick<
      AiServiceConfig,
      | "apiKey"
      | "defaultModel"
      | "mockMode"
      | "defaultTimeoutMs"
      | "defaultMaxRetries"
      | "baseRetryDelayMs"
      | "maxRetryDelayMs"
      | "healthCacheTtlMs"
    >
  >;
  private readonly transport: AiProviderTransport | null;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly logSink?: AiLogSink;

  private cachedHealth: { result: AiHealthCheckResult; expiresAt: number } | null = null;

  constructor(config: AiServiceConfig) {
    this.config = {
      apiKey: config.apiKey.trim(),
      defaultModel: config.defaultModel,
      mockMode: config.mockMode,
      defaultTimeoutMs: config.defaultTimeoutMs,
      defaultMaxRetries: config.defaultMaxRetries,
      baseRetryDelayMs: config.baseRetryDelayMs ?? 450,
      maxRetryDelayMs: config.maxRetryDelayMs ?? 8000,
      healthCacheTtlMs: config.healthCacheTtlMs ?? 30_000,
    };

    this.sleepFn = config.sleep ?? defaultSleep;
    this.logSink = config.logSink;

    if (config.transport) {
      this.transport = config.transport;
    } else if (this.config.mockMode) {
      this.transport = createMockTransport({ simulatedDelayMs: config.mockDelayMs });
    } else if (this.config.apiKey.length > 0) {
      this.transport = createGeminiTransport(this.config.apiKey);
    } else {
      this.transport = null;
    }
  }

  get mode(): AiExecutionMode {
    if (this.transport) return this.transport.mode;
    return this.config.mockMode ? "mock" : "live";
  }

  get isConfigured(): boolean {
    return this.mode === "mock" || this.transport !== null;
  }

  get defaultModel(): string {
    return this.config.defaultModel;
  }

  private computeBackoffMs(attempt: number): number {
    const exponential = this.config.baseRetryDelayMs * 2 ** (attempt - 1);
    const jitter = Math.floor(Math.random() * Math.min(250, exponential * 0.25));
    return Math.min(exponential + jitter, this.config.maxRetryDelayMs);
  }

  private parseAndValidateOutput<TOutput>(
    rawText: string,
    request: AiGenerateRequest<TOutput>
  ): TOutput {
    if (!rawText || rawText.trim().length === 0) {
      throw new AiServiceError({
        code: "AI_EMPTY_RESPONSE",
        message: "The AI model returned an empty response. Please try again.",
        statusCode: 502,
        retryable: true,
      });
    }

    if (!request.responseSchema && !request.zodSchema) {
      return rawText as TOutput;
    }

    const cleaned = stripJsonCodeFences(rawText);
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(cleaned);
    } catch (err) {
      throw new AiServiceError({
        code: "AI_SCHEMA_MISMATCH",
        message: "The AI model returned malformed structured data. Please retry the extraction.",
        statusCode: 502,
        retryable: true,
        details: err instanceof Error ? err.message : "Invalid JSON",
      });
    }

    if (!request.zodSchema) {
      return parsedJson as TOutput;
    }

    const validated = request.zodSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new AiServiceError({
        code: "AI_SCHEMA_MISMATCH",
        message:
          "The AI response did not match the expected study schema. Please retry the extraction.",
        statusCode: 502,
        retryable: true,
        details: validated.error.flatten(),
      });
    }

    return validated.data;
  }

  async generate<TOutput = string>(
    request: AiGenerateRequest<TOutput>
  ): Promise<AiGenerateResult<TOutput>> {
    const callId = crypto.randomUUID().slice(0, 8);
    const model = request.model ?? this.config.defaultModel;
    const attachments = request.attachments ?? [];
    const routePath: AiRoutePath =
      request.routeHint ?? (attachments.length > 0 ? "vision" : "text");
    const timeoutMs = request.timeoutMs ?? this.config.defaultTimeoutMs;
    const maxRetries = request.maxRetries ?? this.config.defaultMaxRetries;
    const temperature = request.temperature ?? 0.2;
    const startedAt = Date.now();

    if (!this.transport) {
      const missingKeyError = new AiServiceError({
        code: "AI_KEY_MISSING",
        message:
          "GEMINI_API_KEY is not configured in your server .env file. Add your key or set AI_MOCK_MODE=true for offline demos.",
        statusCode: 503,
        retryable: false,
      });

      this.emitMetric({
        callId,
        operation: request.operation,
        model,
        mode: "live",
        routePath,
        attempts: 0,
        latencyMs: Date.now() - startedAt,
        usage: ZERO_USAGE,
        status: "error",
        errorCode: missingKeyError.aiCode,
        timestamp: new Date().toISOString(),
      });

      throw missingKeyError;
    }

    let lastError: AiServiceError | null = null;
    const totalUsage: AiTokenUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 };
    const totalAllowedAttempts = Math.max(1, maxRetries + 1);

    for (let attempt = 1; attempt <= totalAllowedAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeoutTimer = setTimeout(() => {
        controller.abort(new Error(`AI request timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      try {
        const transportResponse = await this.transport.generate({
          model,
          operation: request.operation,
          systemInstruction: request.systemInstruction,
          prompt: request.prompt,
          attachments,
          responseSchema: request.responseSchema,
          temperature,
          maxOutputTokens: request.maxOutputTokens,
          signal: controller.signal,
          mockResponse: request.mockResponse,
        });

        clearTimeout(timeoutTimer);

        totalUsage.promptTokens += transportResponse.usage.promptTokens;
        totalUsage.outputTokens += transportResponse.usage.outputTokens;
        totalUsage.totalTokens += transportResponse.usage.totalTokens;

        const validatedData = this.parseAndValidateOutput(transportResponse.text, request);

        const metrics: AiCallMetrics = {
          callId,
          operation: request.operation,
          model,
          mode: this.transport.mode,
          routePath,
          attempts: attempt,
          latencyMs: Date.now() - startedAt,
          usage: totalUsage,
          status: "ok",
          timestamp: new Date().toISOString(),
        };

        this.emitMetric(metrics);

        return {
          data: validatedData,
          rawText: transportResponse.text,
          metrics,
        };
      } catch (rawError) {
        clearTimeout(timeoutTimer);
        const normalized = normalizeAiError(rawError, timeoutMs);
        lastError = normalized;

        const canRetry = normalized.retryable && attempt < totalAllowedAttempts;
        if (canRetry) {
          const delayMs = this.computeBackoffMs(attempt);
          await this.sleepFn(delayMs);
          continue;
        }

        this.emitMetric({
          callId,
          operation: request.operation,
          model,
          mode: this.transport.mode,
          routePath,
          attempts: attempt,
          latencyMs: Date.now() - startedAt,
          usage: totalUsage,
          status: "error",
          errorCode: normalized.aiCode,
          timestamp: new Date().toISOString(),
        });

        throw normalized;
      }
    }

    throw (
      lastError ??
      new AiServiceError({
        code: "AI_PROVIDER_ERROR",
        message: "The AI service could not complete this request.",
        statusCode: 502,
        retryable: false,
      })
    );
  }

  async checkConnection(options: { forceRefresh?: boolean } = {}): Promise<AiHealthCheckResult> {
    const now = Date.now();
    if (!options.forceRefresh && this.cachedHealth && now < this.cachedHealth.expiresAt) {
      return this.cachedHealth.result;
    }

    const checkedAt = new Date().toISOString();

    if (this.mode === "mock") {
      const started = Date.now();
      await this.generate({
        operation: "health_check",
        prompt: "Respond with OK.",
        maxOutputTokens: 8,
        timeoutMs: 5000,
        maxRetries: 0,
        routeHint: "text",
        mockResponse: "OK",
      });
      const result: AiHealthCheckResult = {
        ok: true,
        mode: "mock",
        configured: true,
        model: this.config.defaultModel,
        latencyMs: Date.now() - started,
        message: "AI service active in offline mock mode (AI_MOCK_MODE=true).",
        checkedAt,
      };
      this.cachedHealth = { result, expiresAt: now + this.config.healthCacheTtlMs };
      return result;
    }

    if (!this.transport) {
      const result: AiHealthCheckResult = {
        ok: false,
        mode: "live",
        configured: false,
        model: this.config.defaultModel,
        latencyMs: 0,
        errorCode: "AI_KEY_MISSING",
        message:
          "GEMINI_API_KEY is not set in .env. Add a key or enable AI_MOCK_MODE=true for offline demos.",
        checkedAt,
      };
      this.cachedHealth = { result, expiresAt: now + 5000 };
      return result;
    }

    const started = Date.now();
    try {
      await this.generate({
        operation: "health_check",
        prompt: "Reply with OK.",
        temperature: 0,
        maxOutputTokens: 8,
        timeoutMs: 8000,
        maxRetries: 1,
        routeHint: "text",
      });

      const result: AiHealthCheckResult = {
        ok: true,
        mode: "live",
        configured: true,
        model: this.config.defaultModel,
        latencyMs: Date.now() - started,
        message: `Connected to Gemini (${this.config.defaultModel}).`,
        checkedAt,
      };
      this.cachedHealth = { result, expiresAt: now + this.config.healthCacheTtlMs };
      return result;
    } catch (error) {
      const normalized = normalizeAiError(error, 8000);
      const result: AiHealthCheckResult = {
        ok: false,
        mode: "live",
        configured: true,
        model: this.config.defaultModel,
        latencyMs: Date.now() - started,
        errorCode: normalized.aiCode,
        message: normalized.message,
        checkedAt,
      };
      this.cachedHealth = { result, expiresAt: now + 10_000 };
      return result;
    }
  }

  private emitMetric(metric: AiCallMetrics): void {
    recordAiCallMetric(metric, this.logSink);
  }
}
