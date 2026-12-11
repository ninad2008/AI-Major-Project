import { describe, expect, it, vi } from "vitest";
import { Type } from "@google/genai";
import { z } from "zod";
import { AiService } from "@/lib/ai/service";
import { resolveDocumentAiRoute } from "@/lib/ai/routing";
import {
  AiServiceError,
  type AiCallMetrics,
  type AiProviderTransport,
  type AiTransportCallParams,
} from "@/lib/ai/types";

const studyNoteSchema = z.object({
  summary: z.string().min(1),
  keyPoints: z.array(
    z.object({
      title: z.string().min(1),
      pageNumber: z.number().int().min(1),
      quote: z.string().min(1),
    })
  ),
});

const studyNoteResponseSchema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    keyPoints: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          pageNumber: { type: Type.INTEGER },
          quote: { type: Type.STRING },
        },
        required: ["title", "pageNumber", "quote"],
      },
    },
  },
  required: ["summary", "keyPoints"],
};

describe("Document AI routing logic (text vs vision)", () => {
  it("routes text-based PDF, DOCX, and PPTX through the text path", () => {
    const digitalPdf = resolveDocumentAiRoute({
      type: "PDF",
      requiresVisionOcr: false,
      sourceUnitTextLength: 4200,
    });
    expect(digitalPdf.routePath).toBe("text");
    expect(digitalPdf.attachmentStrategy).toBe("none");

    const docx = resolveDocumentAiRoute({
      type: "DOCX",
      requiresVisionOcr: false,
      sourceUnitTextLength: 1800,
    });
    expect(docx.routePath).toBe("text");
    expect(docx.attachmentStrategy).toBe("none");

    const pptx = resolveDocumentAiRoute({
      type: "PPTX",
      requiresVisionOcr: false,
      sourceUnitTextLength: 900,
    });
    expect(pptx.routePath).toBe("text");
    expect(pptx.attachmentStrategy).toBe("none");
  });

  it("routes scanned PDFs, images, and image-only slides through the vision path", () => {
    const scannedPdf = resolveDocumentAiRoute({
      type: "PDF",
      requiresVisionOcr: true,
      sourceUnitTextLength: 0,
    });
    expect(scannedPdf.routePath).toBe("vision");
    expect(scannedPdf.attachmentStrategy).toBe("original_file");

    const photo = resolveDocumentAiRoute({
      type: "IMAGE",
      requiresVisionOcr: true,
    });
    expect(photo.routePath).toBe("vision");
    expect(photo.attachmentStrategy).toBe("original_file");

    const imageOnlyDeck = resolveDocumentAiRoute({
      type: "PPTX",
      requiresVisionOcr: true,
      embeddedAssetCount: 6,
    });
    expect(imageOnlyDeck.routePath).toBe("vision");
    expect(imageOnlyDeck.attachmentStrategy).toBe("embedded_assets");
  });
});

describe("AiService typed interface, retries, timeouts, logging, and mock mode", () => {
  it("supports structured JSON schema output + multimodal attachments + token/latency logging", async () => {
    const logs: AiCallMetrics[] = [];
    const capturedCalls: AiTransportCallParams[] = [];

    const fakeTransport: AiProviderTransport = {
      mode: "live",
      async generate(params) {
        capturedCalls.push(params);
        return {
          text: JSON.stringify({
            summary: "Competitive inhibition raises Km without altering Vmax.",
            keyPoints: [
              {
                title: "Active-site competition",
                pageNumber: 4,
                quote: "Competitive inhibitors bind reversibly to the free enzyme's active site.",
              },
            ],
          }),
          usage: { promptTokens: 410, outputTokens: 95, totalTokens: 505 },
          finishReason: "STOP",
        };
      },
    };

    const service = new AiService({
      apiKey: "test-key",
      defaultModel: "gemini-2.5-flash",
      mockMode: false,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 2,
      transport: fakeTransport,
      logSink: (entry) => logs.push(entry),
    });

    const result = await service.generate({
      operation: "document_extract",
      prompt: "Extract key concepts from this scanned page.",
      attachments: [
        {
          mimeType: "image/png",
          data: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
          label: "page-4.png",
        },
      ],
      responseSchema: studyNoteResponseSchema,
      zodSchema: studyNoteSchema,
    });

    expect(result.data.summary).toContain("Competitive inhibition");
    expect(result.data.keyPoints[0].pageNumber).toBe(4);
    expect(capturedCalls[0]?.attachments).toHaveLength(1);
    expect(result.metrics.routePath).toBe("vision");
    expect(result.metrics.usage).toEqual({
      promptTokens: 410,
      outputTokens: 95,
      totalTokens: 505,
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].status).toBe("ok");
    expect(logs[0].latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("retries with exponential backoff on transient 429/503 errors and succeeds", async () => {
    const backoffDelays: number[] = [];
    let attemptCount = 0;

    const flakyTransport: AiProviderTransport = {
      mode: "live",
      async generate() {
        attemptCount += 1;
        if (attemptCount === 1) {
          const err = new Error("429 RESOURCE_EXHAUSTED: rate limit");
          Object.assign(err, { status: 429 });
          throw err;
        }
        if (attemptCount === 2) {
          const err = new Error("503 Service Unavailable");
          Object.assign(err, { status: 503 });
          throw err;
        }
        return {
          text: "Recovered response",
          usage: { promptTokens: 20, outputTokens: 10, totalTokens: 30 },
        };
      },
    };

    const service = new AiService({
      apiKey: "test-key",
      defaultModel: "gemini-2.5-flash",
      mockMode: false,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 3,
      baseRetryDelayMs: 100,
      transport: flakyTransport,
      sleep: async (ms) => {
        backoffDelays.push(ms);
      },
      logSink: () => {},
    });

    const result = await service.generate({
      operation: "retry_test",
      prompt: "Summarize paragraph 1",
    });

    expect(result.data).toBe("Recovered response");
    expect(result.metrics.attempts).toBe(3);
    expect(backoffDelays).toHaveLength(2);
    expect(backoffDelays[1]).toBeGreaterThanOrEqual(backoffDelays[0]);
  });

  it("does not retry non-retryable authentication errors and returns a graceful message", async () => {
    const generateSpy = vi.fn(async () => {
      const err = new Error("API_KEY_INVALID");
      Object.assign(err, { status: 401 });
      throw err;
    });

    const service = new AiService({
      apiKey: "bad-key",
      defaultModel: "gemini-2.5-flash",
      mockMode: false,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 3,
      transport: { mode: "live", generate: generateSpy },
      sleep: async () => {},
      logSink: () => {},
    });

    await expect(
      service.generate({ operation: "auth_fail_test", prompt: "Hello" })
    ).rejects.toSatisfy((error: unknown) => {
      return (
        error instanceof AiServiceError &&
        error.aiCode === "AI_AUTH_FAILED" &&
        error.retryable === false &&
        /GEMINI_API_KEY/i.test(error.message)
      );
    });

    expect(generateSpy).toHaveBeenCalledTimes(1);
  });

  it("enforces per-attempt timeouts and returns a graceful AI_TIMEOUT error", async () => {
    const slowTransport: AiProviderTransport = {
      mode: "live",
      generate({ signal }) {
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            const err = new Error("Request aborted due to timeout");
            err.name = "AbortError";
            reject(err);
          });
        });
      },
    };

    const service = new AiService({
      apiKey: "test-key",
      defaultModel: "gemini-2.5-flash",
      mockMode: false,
      defaultTimeoutMs: 40,
      defaultMaxRetries: 1,
      transport: slowTransport,
      sleep: async () => {},
      logSink: () => {},
    });

    await expect(
      service.generate({ operation: "timeout_test", prompt: "Analyze large scan" })
    ).rejects.toSatisfy((error: unknown) => {
      return (
        error instanceof AiServiceError &&
        error.aiCode === "AI_TIMEOUT" &&
        error.statusCode === 504 &&
        /timed out/i.test(error.message)
      );
    });
  });

  it("runs completely offline in mock mode with structured schema validation", async () => {
    const logs: AiCallMetrics[] = [];
    const mockService = new AiService({
      apiKey: "",
      defaultModel: "gemini-2.5-flash",
      mockMode: true,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 1,
      mockDelayMs: 0,
      logSink: (entry) => logs.push(entry),
    });

    const result = await mockService.generate({
      operation: "offline_demo_extract",
      prompt: "Summarize lecture notes.",
      responseSchema: studyNoteResponseSchema,
      zodSchema: studyNoteSchema,
    });

    expect(result.metrics.mode).toBe("mock");
    expect(result.data.summary.length).toBeGreaterThan(10);
    expect(result.data.keyPoints).toHaveLength(1);
    expect(result.metrics.usage.totalTokens).toBeGreaterThan(0);
    expect(logs).toHaveLength(1);

    const health = await mockService.checkConnection({ forceRefresh: true });
    expect(health.ok).toBe(true);
    expect(health.mode).toBe("mock");
  });

  it("reports graceful unconfigured status on checkConnection when API key is missing", async () => {
    const unconfigured = new AiService({
      apiKey: "",
      defaultModel: "gemini-2.5-flash",
      mockMode: false,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 1,
      logSink: () => {},
    });

    const health = await unconfigured.checkConnection({ forceRefresh: true });
    expect(health.ok).toBe(false);
    expect(health.configured).toBe(false);
    expect(health.errorCode).toBe("AI_KEY_MISSING");
    expect(health.message).toMatch(/AI_MOCK_MODE=true/i);
  });
});
