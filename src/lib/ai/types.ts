import type { Schema } from "@google/genai";
import type { z } from "zod";
import { AppError } from "@/lib/errors";

export type AiRoutePath = "text" | "vision";
export type AiExecutionMode = "live" | "mock";

export interface AiMediaAttachment {
  mimeType: string;
  data: Buffer | Uint8Array;
  label?: string;
}

export type AiJsonSchema = Schema;

export interface AiGenerateRequest<TOutput = string> {
  /** Logical name of the AI operation for logging (e.g. "document_extract", "grounded_qa"). */
  operation: string;
  /** Optional system prompt governing tone, citations, and formatting rules. */
  systemInstruction?: string;
  /** Primary user / task prompt text. */
  prompt: string;
  /** Multimodal binary attachments (images or scanned PDFs) processed on the vision path. */
  attachments?: AiMediaAttachment[];
  /** Gemini-compatible structured JSON schema. When provided, forces JSON output. */
  responseSchema?: AiJsonSchema;
  /** Optional Zod schema to validate and type-narrow structured JSON responses at runtime. */
  zodSchema?: z.ZodType<TOutput>;
  /** Sampling temperature (defaults to 0.2 for academic precision). */
  temperature?: number;
  /** Maximum output tokens for the response. */
  maxOutputTokens?: number;
  /** Override the default configured Gemini model. */
  model?: string;
  /** Per-attempt timeout in milliseconds. */
  timeoutMs?: number;
  /** Maximum retry attempts after the initial call on retryable failures. */
  maxRetries?: number;
  /** Explicit route hint ("text" vs "vision"); inferred from attachments if omitted. */
  routeHint?: AiRoutePath;
  /** Optional deterministic payload returned when AI_MOCK_MODE=true. */
  mockResponse?: TOutput;
}

export interface AiTokenUsage {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface AiCallMetrics {
  callId: string;
  operation: string;
  model: string;
  mode: AiExecutionMode;
  routePath: AiRoutePath;
  attempts: number;
  latencyMs: number;
  usage: AiTokenUsage;
  status: "ok" | "error";
  errorCode?: AiErrorCode;
  timestamp: string;
}

export interface AiGenerateResult<TOutput = string> {
  data: TOutput;
  rawText: string;
  metrics: AiCallMetrics;
}

export interface AiHealthCheckResult {
  ok: boolean;
  mode: AiExecutionMode;
  configured: boolean;
  model: string;
  latencyMs: number;
  message: string;
  errorCode?: AiErrorCode;
  checkedAt: string;
}

export type AiErrorCode =
  | "AI_KEY_MISSING"
  | "AI_AUTH_FAILED"
  | "AI_RATE_LIMITED"
  | "AI_TIMEOUT"
  | "AI_SCHEMA_MISMATCH"
  | "AI_SAFETY_BLOCKED"
  | "AI_EMPTY_RESPONSE"
  | "AI_NETWORK_ERROR"
  | "AI_INVALID_REQUEST"
  | "AI_PROVIDER_ERROR";

export class AiServiceError extends AppError {
  readonly retryable: boolean;
  readonly aiCode: AiErrorCode;

  constructor(options: {
    code: AiErrorCode;
    message: string;
    statusCode: number;
    retryable: boolean;
    details?: unknown;
  }) {
    super(options.code, options.message, options.statusCode, options.details);
    this.name = "AiServiceError";
    this.aiCode = options.code;
    this.retryable = options.retryable;
  }
}

export interface AiTransportCallParams {
  model: string;
  operation: string;
  systemInstruction?: string;
  prompt: string;
  attachments: AiMediaAttachment[];
  responseSchema?: AiJsonSchema;
  temperature: number;
  maxOutputTokens?: number;
  signal: AbortSignal;
  mockResponse?: unknown;
}

export interface AiTransportResponse {
  text: string;
  usage: AiTokenUsage;
  finishReason?: string;
}

export interface AiProviderTransport {
  readonly mode: AiExecutionMode;
  generate(params: AiTransportCallParams): Promise<AiTransportResponse>;
}
