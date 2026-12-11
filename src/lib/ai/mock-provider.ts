import { Type, type Schema } from "@google/genai";
import type {
  AiProviderTransport,
  AiTransportCallParams,
  AiTransportResponse,
} from "@/lib/ai/types";

function estimateTokenCount(text: string, attachmentBytes: number): number {
  const textTokens = Math.max(1, Math.ceil(text.length / 4));
  // Rough multimodal approximation (~258 tokens per image/page unit)
  const mediaTokens = attachmentBytes > 0 ? Math.max(258, Math.ceil(attachmentBytes / 4096)) : 0;
  return textTokens + mediaTokens;
}

function synthesizeFromSchema(schema: Schema, fieldName = "value", depth = 0): unknown {
  if (depth > 5) return null;

  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum[0];
  }

  const schemaType = String(schema.type ?? "").toUpperCase();

  switch (schemaType) {
    case String(Type.OBJECT):
    case "OBJECT": {
      const obj: Record<string, unknown> = {};
      const props = schema.properties ?? {};
      for (const [key, propSchema] of Object.entries(props)) {
        obj[key] = synthesizeFromSchema(propSchema, key, depth + 1);
      }
      return obj;
    }

    case String(Type.ARRAY):
    case "ARRAY": {
      if (!schema.items) return [];
      return [synthesizeFromSchema(schema.items, fieldName, depth + 1)];
    }

    case String(Type.NUMBER):
    case String(Type.INTEGER):
    case "NUMBER":
    case "INTEGER": {
      if (/page|slide|index|unit/i.test(fieldName)) return 1;
      if (/importance|priority/i.test(fieldName)) return 2;
      if (/time|minutes/i.test(fieldName)) return 4;
      return 1;
    }

    case String(Type.BOOLEAN):
    case "BOOLEAN": {
      if (/notfound|error/i.test(fieldName)) return false;
      return true;
    }

    case String(Type.STRING):
    case "STRING":
    default: {
      if (/summary/i.test(fieldName)) {
        return "Offline mock summary generated for demo purposes. Enable a live GEMINI_API_KEY and disable AI_MOCK_MODE for real extraction.";
      }
      if (/quote/i.test(fieldName)) {
        return "Exact source quote placeholder from offline mock mode.";
      }
      if (/title/i.test(fieldName)) {
        return "Mock Academic Concept";
      }
      if (/difficulty/i.test(fieldName)) {
        return "Intermediate";
      }
      if (/confidence/i.test(fieldName)) {
        return "HIGH";
      }
      return `[Mock ${fieldName}]`;
    }
  }
}

export interface MockTransportOptions {
  /** Artificial latency in ms for realistic offline demos (defaults to 40ms). */
  simulatedDelayMs?: number;
}

export function createMockTransport(options: MockTransportOptions = {}): AiProviderTransport {
  const delayMs = options.simulatedDelayMs ?? 40;

  return {
    mode: "mock",
    async generate(params: AiTransportCallParams): Promise<AiTransportResponse> {
      if (params.signal.aborted) {
        const abortErr = new Error("Mock AI request aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }

      if (delayMs > 0) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            params.signal.removeEventListener("abort", onAbort);
            resolve();
          }, delayMs);

          const onAbort = () => {
            clearTimeout(timer);
            const err = new Error("Mock AI request timed out");
            err.name = "AbortError";
            reject(err);
          };

          params.signal.addEventListener("abort", onAbort, { once: true });
        });
      }

      let outputText: string;
      if (params.mockResponse !== undefined) {
        outputText =
          typeof params.mockResponse === "string"
            ? params.mockResponse
            : JSON.stringify(params.mockResponse);
      } else if (params.responseSchema) {
        const synthesized = synthesizeFromSchema(params.responseSchema);
        outputText = JSON.stringify(synthesized);
      } else if (params.operation === "health_check") {
        outputText = "OK";
      } else {
        const pathLabel = params.attachments.length > 0 ? "vision" : "text";
        outputText = `[Offline Mock Mode · ${pathLabel} path] Analyzed "${params.operation}" successfully with ${params.attachments.length} attachment(s).`;
      }

      const attachmentBytes = params.attachments.reduce(
        (sum, item) => sum + item.data.byteLength,
        0
      );
      const promptTokens = estimateTokenCount(
        `${params.systemInstruction ?? ""}\n${params.prompt}`,
        attachmentBytes
      );
      const outputTokens = estimateTokenCount(outputText, 0);

      return {
        text: outputText,
        usage: {
          promptTokens,
          outputTokens,
          totalTokens: promptTokens + outputTokens,
        },
        finishReason: "STOP",
      };
    },
  };
}
