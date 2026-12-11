import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAiService, prepareDocumentAiPayload } from "@/lib/ai";
import { errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { assertDocumentOwnedByUser } from "@/lib/ownership";
import {
  BUILT_IN_PROMPT_SLUGS,
  getBuiltInPromptDefinition,
  renderPromptTemplate,
  type BuiltInPromptSlug,
} from "@/lib/prompts";
import { getPromptTemplateBySlug } from "@/lib/prompts/registry";
import { computeCompletenessScore } from "@/lib/prompt-lab/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const slugEnum = z.enum([
  BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
  BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
  BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
]);

const runRequestSchema = z.object({
  documentId: z.string().trim().min(1),
  runs: z
    .array(
      z.object({
        slug: slugEnum,
        version: z.number().int().min(1).optional(),
        customSystemInstruction: z.string().trim().min(10).optional(),
        customUserPromptTemplate: z.string().trim().min(10).optional(),
        temperature: z.number().min(0).max(1).optional(),
        modelId: z.string().trim().min(1).optional(),
      })
    )
    .min(1)
    .max(3),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const parsed = runRequestSchema.parse(body);
    await assertDocumentOwnedByUser(parsed.documentId, user.id);

    const prepared = await prepareDocumentAiPayload(parsed.documentId);
    const ai = getAiService();

    const columnResults = await Promise.all(
      parsed.runs.map(async (item) => {
        const slug: BuiltInPromptSlug = item.slug;
        const { selectedVersion } = await getPromptTemplateBySlug(slug, item.version);
        const definition = getBuiltInPromptDefinition(slug);

        const systemInstruction = item.customSystemInstruction ?? selectedVersion.systemInstruction;
        const userTemplate = item.customUserPromptTemplate ?? selectedVersion.userPromptTemplate;
        const temperature = item.temperature ?? selectedVersion.temperature;
        const isCustomVariant = Boolean(
          item.customSystemInstruction || item.customUserPromptTemplate
        );

        const renderedPrompt = renderPromptTemplate(userTemplate, {
          documentTitle: `${prepared.title} (${prepared.originalFilename})`,
          additionalInstructions: "None",
          sourceContent:
            prepared.sourceContextText ||
            "(Primary content is in the attached image/PDF visual inputs.)",
        });

        try {
          const aiResult = await ai.generate({
            operation: `prompt-lab:${slug}:v${selectedVersion.version}`,
            model: item.modelId,
            systemInstruction,
            prompt: renderedPrompt,
            attachments: prepared.attachments,
            responseSchema: definition.responseSchema,
            zodSchema: definition.zodSchema,
            temperature,
            routeHint: prepared.route.routePath,
            mockResponse: definition.mockOutput,
          });

          const completeness = computeCompletenessScore(slug, aiResult.data);

          const saved = await prisma.promptLabRun.create({
            data: {
              documentId: parsed.documentId,
              promptSlug: slug,
              promptVersion: selectedVersion.version,
              promptVersionTag: isCustomVariant
                ? `${selectedVersion.versionTag}-draft`
                : selectedVersion.versionTag,
              customPromptText: isCustomVariant ? systemInstruction : null,
              modelId: aiResult.metrics.model,
              providerName: "Gemini",
              routePath: aiResult.metrics.routePath,
              mode: aiResult.metrics.mode,
              outputJson: JSON.stringify(aiResult.data),
              latencyMs: aiResult.metrics.latencyMs,
              promptTokens: aiResult.metrics.usage.promptTokens,
              outputTokens: aiResult.metrics.usage.outputTokens,
              totalTokens: aiResult.metrics.usage.totalTokens,
              completenessScore: completeness.score,
            },
          });

          return {
            runId: saved.id,
            slug,
            status: "ok" as const,
            version: selectedVersion.version,
            versionTag: saved.promptVersionTag,
            isCustomVariant,
            systemInstruction,
            userPromptTemplate: userTemplate,
            modelId: saved.modelId,
            routePath: saved.routePath,
            mode: saved.mode,
            output: aiResult.data,
            latencyMs: saved.latencyMs,
            promptTokens: saved.promptTokens,
            outputTokens: saved.outputTokens,
            totalTokens: saved.totalTokens,
            completeness,
            userRating: saved.userRating,
            errorMessage: null,
            createdAt: saved.createdAt.toISOString(),
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : "Prompt execution failed.";
          const savedFailed = await prisma.promptLabRun.create({
            data: {
              documentId: parsed.documentId,
              promptSlug: slug,
              promptVersion: selectedVersion.version,
              promptVersionTag: selectedVersion.versionTag,
              customPromptText: isCustomVariant ? systemInstruction : null,
              modelId: item.modelId ?? ai.defaultModel,
              providerName: "Gemini",
              routePath: prepared.route.routePath,
              mode: ai.mode,
              outputJson: "{}",
              latencyMs: 0,
              completenessScore: 0,
              errorMessage: message,
            },
          });

          return {
            runId: savedFailed.id,
            slug,
            status: "error" as const,
            version: selectedVersion.version,
            versionTag: savedFailed.promptVersionTag,
            isCustomVariant,
            systemInstruction,
            userPromptTemplate: userTemplate,
            modelId: savedFailed.modelId,
            routePath: savedFailed.routePath,
            mode: savedFailed.mode,
            output: null,
            latencyMs: 0,
            promptTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            completeness: { score: 0, breakdown: [] },
            userRating: null,
            errorMessage: message,
            createdAt: savedFailed.createdAt.toISOString(),
          };
        }
      })
    );

    return okResponse({
      documentId: parsed.documentId,
      route: prepared.route,
      results: columnResults,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
