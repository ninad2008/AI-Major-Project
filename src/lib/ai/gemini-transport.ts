import { GoogleGenAI, type Part } from "@google/genai";
import {
  AiServiceError,
  type AiProviderTransport,
  type AiTransportCallParams,
  type AiTransportResponse,
} from "@/lib/ai/types";

export function createGeminiTransport(apiKey: string): AiProviderTransport {
  const client = new GoogleGenAI({ apiKey });

  return {
    mode: "live",
    async generate(params: AiTransportCallParams): Promise<AiTransportResponse> {
      const parts: Part[] = [];

      for (const attachment of params.attachments) {
        if (attachment.label) {
          parts.push({ text: `[Attachment: ${attachment.label}]` });
        }
        const base64Data = Buffer.from(attachment.data).toString("base64");
        parts.push({
          inlineData: {
            mimeType: attachment.mimeType,
            data: base64Data,
          },
        });
      }

      parts.push({ text: params.prompt });

      const response = await client.models.generateContent({
        model: params.model,
        contents: [{ role: "user", parts }],
        config: {
          temperature: params.temperature,
          ...(params.maxOutputTokens ? { maxOutputTokens: params.maxOutputTokens } : {}),
          ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
          ...(params.responseSchema
            ? {
                responseMimeType: "application/json",
                responseSchema: params.responseSchema,
              }
            : {}),
          abortSignal: params.signal,
        },
      });

      const candidate = response.candidates?.[0];
      const finishReason = candidate?.finishReason ? String(candidate.finishReason) : undefined;

      if (finishReason === "SAFETY" || finishReason === "PROHIBITED_CONTENT") {
        throw new AiServiceError({
          code: "AI_SAFETY_BLOCKED",
          message:
            "The AI model declined to process part of this content due to safety filters. Try re-running on a specific section.",
          statusCode: 422,
          retryable: false,
        });
      }

      const text = response.text ?? "";
      const usageMeta = response.usageMetadata;
      const promptTokens = usageMeta?.promptTokenCount ?? 0;
      const outputTokens = usageMeta?.candidatesTokenCount ?? 0;
      const totalTokens = usageMeta?.totalTokenCount ?? promptTokens + outputTokens;

      return {
        text,
        usage: {
          promptTokens,
          outputTokens,
          totalTokens,
        },
        finishReason,
      };
    },
  };
}
