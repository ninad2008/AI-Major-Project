import "server-only";
import type { AssistantProfile, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isAiMockMode } from "@/lib/env";
import { getAiService, prepareDocumentAiPayload } from "@/lib/ai";
import {
  getBuiltInPromptDefinition,
  renderPromptTemplate,
  type BuiltInPromptSlug,
} from "@/lib/prompts";
import { getPromptTemplateBySlug } from "@/lib/prompts/registry";
import { computeCompletenessScore } from "@/lib/prompt-lab/analytics";

export interface AssistantProfileDTO extends AssistantProfile {
  envKeyConfigured: boolean;
}

const BUILT_IN_ASSISTANTS = [
  {
    name: "Gemini 2.5 Flash",
    provider: "gemini",
    modelId: "gemini-2.5-flash",
    enabled: true,
    isBuiltIn: true,
    supportsVision: true,
    supportsJsonSchema: true,
    contextWindowLabel: "1M tokens",
    strengths:
      "Fast multimodal vision, reliable strict JSON schemas, strong daily balance of speed and citation precision.",
    limitations: "Can condense multi-step mathematical proofs compared to larger reasoning models.",
    apiKeyEnvVar: "GEMINI_API_KEY",
    baseUrl: null,
  },
  {
    name: "Gemini 2.5 Pro",
    provider: "gemini",
    modelId: "gemini-2.5-pro",
    enabled: true,
    isBuiltIn: true,
    supportsVision: true,
    supportsJsonSchema: true,
    contextWindowLabel: "1M tokens",
    strengths:
      "Deep academic reasoning, complex equations, multi-table comparisons, and dense graduate-level papers.",
    limitations: "Higher latency and higher token cost per document run.",
    apiKeyEnvVar: "GEMINI_API_KEY",
    baseUrl: null,
  },
  {
    name: "Gemini 2.0 Flash",
    provider: "gemini",
    modelId: "gemini-2.0-flash",
    enabled: false,
    isBuiltIn: true,
    supportsVision: true,
    supportsJsonSchema: true,
    contextWindowLabel: "1M tokens",
    strengths: "Ultra-fast lightweight processing for quick lecture skims and large slide decks.",
    limitations: "Lower OCR fidelity on messy handwriting and complex nested extraction tables.",
    apiKeyEnvVar: "GEMINI_API_KEY",
    baseUrl: null,
  },
];

let assistantsSeeded = false;

export async function ensureBuiltInAssistantsSeeded(
  db: PrismaClient = prisma,
  options: { force?: boolean } = {}
): Promise<void> {
  if (assistantsSeeded && !options.force && db === prisma) return;

  for (const item of BUILT_IN_ASSISTANTS) {
    const exists = await db.assistantProfile.findUnique({
      where: { modelId: item.modelId },
      select: { id: true },
    });
    if (!exists) {
      await db.assistantProfile.create({ data: item });
    }
  }

  if (db === prisma) {
    assistantsSeeded = true;
  }
}

export function isEnvVarSet(envVarName: string): boolean {
  const value = process.env[envVarName];
  return typeof value === "string" && value.trim().length > 0;
}

export async function listAssistantProfiles(
  db: PrismaClient = prisma
): Promise<AssistantProfileDTO[]> {
  await ensureBuiltInAssistantsSeeded(db);
  const profiles = await db.assistantProfile.findMany({
    orderBy: [{ enabled: "desc" }, { isBuiltIn: "desc" }, { name: "asc" }],
  });

  const mock = isAiMockMode();
  return profiles.map((p) => ({
    ...p,
    envKeyConfigured: mock || isEnvVarSet(p.apiKeyEnvVar),
  }));
}

export interface AssistantComparisonRow {
  assistantId: string;
  name: string;
  provider: string;
  modelId: string;
  status: "ok" | "error";
  mode: "live" | "mock";
  routePath: "text" | "vision";
  capabilities: {
    supportsVision: boolean;
    supportsJsonSchema: boolean;
    contextWindowLabel: string;
  };
  strengths: string;
  limitations: string;
  latencyMs: number;
  tokensPerSecond: number | null;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  completenessScore: number;
  output: unknown | null;
  errorMessage: string | null;
}

async function runOpenAiCompatibleAssistant(params: {
  profile: AssistantProfile;
  systemInstruction: string;
  prompt: string;
  hasVisionAttachments: boolean;
}): Promise<{
  rawText: string;
  latencyMs: number;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}> {
  const apiKey = process.env[params.profile.apiKeyEnvVar]?.trim();
  if (!apiKey) {
    throw new Error(
      `Environment variable ${params.profile.apiKeyEnvVar} is not configured in .env.`
    );
  }

  const endpoint = (params.profile.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch(`${endpoint}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: params.profile.modelId,
        temperature: 0.15,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: params.systemInstruction },
          {
            role: "user",
            content:
              params.hasVisionAttachments && !params.profile.supportsVision
                ? `${params.prompt}\n\n[Note: This provider profile is text-only; image attachments were omitted.]`
                : params.prompt,
          },
        ],
      }),
      signal: controller.signal,
    });

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(body?.error?.message ?? `Provider returned HTTP ${res.status}`);
    }

    const rawText = String(body?.choices?.[0]?.message?.content ?? "");
    const promptTokens = Number(body?.usage?.prompt_tokens ?? 0);
    const outputTokens = Number(body?.usage?.completion_tokens ?? 0);
    const totalTokens = Number(body?.usage?.total_tokens ?? promptTokens + outputTokens);

    return {
      rawText,
      latencyMs: Date.now() - startedAt,
      promptTokens,
      outputTokens,
      totalTokens,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function compareAssistantsOnDocument(params: {
  documentId: string;
  promptSlug: BuiltInPromptSlug;
  assistantIds: string[];
}): Promise<AssistantComparisonRow[]> {
  await ensureBuiltInAssistantsSeeded();

  const [profiles, prepared, promptLookup] = await Promise.all([
    prisma.assistantProfile.findMany({
      where: { id: { in: params.assistantIds } },
    }),
    prepareDocumentAiPayload(params.documentId),
    getPromptTemplateBySlug(params.promptSlug),
  ]);

  const definition = getBuiltInPromptDefinition(params.promptSlug);
  const activeVersion = promptLookup.selectedVersion;
  const mockMode = isAiMockMode();

  const renderedPrompt = renderPromptTemplate(activeVersion.userPromptTemplate, {
    documentTitle: `${prepared.title} (${prepared.originalFilename})`,
    additionalInstructions: "None",
    sourceContent:
      prepared.sourceContextText ||
      "(Primary content is attached as multimodal visual pages/images.)",
  });

  const results = await Promise.all(
    profiles.map(async (profile): Promise<AssistantComparisonRow> => {
      const baseMeta = {
        assistantId: profile.id,
        name: profile.name,
        provider: profile.provider,
        modelId: profile.modelId,
        capabilities: {
          supportsVision: profile.supportsVision,
          supportsJsonSchema: profile.supportsJsonSchema,
          contextWindowLabel: profile.contextWindowLabel,
        },
        strengths: profile.strengths,
        limitations: profile.limitations,
      };

      try {
        if (profile.provider === "gemini" || mockMode) {
          const ai = getAiService();
          const res = await ai.generate({
            operation: `compare:${profile.modelId}:${params.promptSlug}`,
            model: profile.modelId,
            systemInstruction: activeVersion.systemInstruction,
            prompt: renderedPrompt,
            attachments: profile.supportsVision ? prepared.attachments : [],
            responseSchema: definition.responseSchema,
            zodSchema: definition.zodSchema,
            temperature: activeVersion.temperature,
            routeHint:
              profile.supportsVision && prepared.attachments.length > 0 ? "vision" : "text",
            mockResponse: definition.mockOutput,
          });

          // Give distinct realistic comparison timing in offline mock mode for Flash vs Pro demos
          const mockLatencyAdjust =
            res.metrics.mode === "mock"
              ? profile.modelId.includes("pro")
                ? 420
                : profile.modelId.includes("2.0")
                  ? 110
                  : 195
              : 0;
          const latencyMs = Math.max(1, res.metrics.latencyMs + mockLatencyAdjust);
          const completeness = computeCompletenessScore(params.promptSlug, res.data);
          const tps =
            latencyMs > 0 && res.metrics.usage.outputTokens > 0
              ? Math.round((res.metrics.usage.outputTokens / (latencyMs / 1000)) * 10) / 10
              : null;

          return {
            ...baseMeta,
            status: "ok",
            mode: res.metrics.mode,
            routePath: res.metrics.routePath,
            latencyMs,
            tokensPerSecond: tps,
            promptTokens: res.metrics.usage.promptTokens,
            outputTokens: res.metrics.usage.outputTokens,
            totalTokens: res.metrics.usage.totalTokens,
            completenessScore: completeness.score,
            output: res.data,
            errorMessage: null,
          };
        }

        // OpenAI-compatible provider path
        const ext = await runOpenAiCompatibleAssistant({
          profile,
          systemInstruction: activeVersion.systemInstruction,
          prompt: renderedPrompt,
          hasVisionAttachments: prepared.attachments.length > 0,
        });

        const parsedJson = JSON.parse(ext.rawText);
        const validated = definition.zodSchema.safeParse(parsedJson);
        const output = validated.success ? validated.data : parsedJson;
        const completeness = computeCompletenessScore(params.promptSlug, output);
        const tps =
          ext.latencyMs > 0 && ext.outputTokens > 0
            ? Math.round((ext.outputTokens / (ext.latencyMs / 1000)) * 10) / 10
            : null;

        return {
          ...baseMeta,
          status: "ok",
          mode: "live",
          routePath: "text",
          latencyMs: ext.latencyMs,
          tokensPerSecond: tps,
          promptTokens: ext.promptTokens,
          outputTokens: ext.outputTokens,
          totalTokens: ext.totalTokens,
          completenessScore: completeness.score,
          output,
          errorMessage: validated.success
            ? null
            : "Returned JSON partially deviated from strict Zod schema.",
        };
      } catch (err) {
        return {
          ...baseMeta,
          status: "error",
          mode: mockMode ? "mock" : "live",
          routePath: prepared.route.routePath,
          latencyMs: 0,
          tokensPerSecond: null,
          promptTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          completenessScore: 0,
          output: null,
          errorMessage: err instanceof Error ? err.message : "Assistant run failed.",
        };
      }
    })
  );

  return results;
}
