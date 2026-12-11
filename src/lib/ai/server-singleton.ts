import "server-only";
import { getServerEnv } from "@/lib/env";
import { AiService } from "@/lib/ai/service";

let cachedInstance: { signature: string; service: AiService } | null = null;

export function getAiService(): AiService {
  const env = getServerEnv();
  const signature = [
    env.AI_MOCK_MODE ? "mock" : "live",
    env.GEMINI_API_KEY.length > 0 ? `key:${env.GEMINI_API_KEY.slice(-4)}` : "nokey",
    env.GEMINI_MODEL,
    env.AI_TIMEOUT_MS,
    env.AI_MAX_RETRIES,
  ].join("|");

  if (cachedInstance && cachedInstance.signature === signature) {
    return cachedInstance.service;
  }

  const service = new AiService({
    apiKey: env.GEMINI_API_KEY,
    defaultModel: env.GEMINI_MODEL,
    mockMode: env.AI_MOCK_MODE,
    defaultTimeoutMs: env.AI_TIMEOUT_MS,
    defaultMaxRetries: env.AI_MAX_RETRIES,
  });

  cachedInstance = { signature, service };
  return service;
}
