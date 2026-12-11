import "server-only";

export { getAiService } from "@/lib/ai/server-singleton";
export { AiService, normalizeAiError } from "@/lib/ai/service";
export { resolveDocumentAiRoute } from "@/lib/ai/routing";
export { prepareDocumentAiPayload, generateForDocument } from "@/lib/ai/document-runner";
export { getRecentAiCallMetrics, clearRecentAiCallMetrics } from "@/lib/ai/logger";
export {
  AiServiceError,
  type AiCallMetrics,
  type AiErrorCode,
  type AiExecutionMode,
  type AiGenerateRequest,
  type AiGenerateResult,
  type AiHealthCheckResult,
  type AiJsonSchema,
  type AiMediaAttachment,
  type AiRoutePath,
  type AiTokenUsage,
} from "@/lib/ai/types";
