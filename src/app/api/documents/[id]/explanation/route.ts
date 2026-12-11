import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { generateForDocument } from "@/lib/ai";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import {
  buildMockReadingLevelExplanation,
  buildReadingLevelSystemPrompt,
  ReadingLevelExplanationGeminiSchema,
  ReadingLevelExplanationZodSchema,
  type ReadingLevel,
  type ReadingLevelExplanation,
} from "@/lib/prompts/reading-level";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  level: z.enum(["simple", "standard", "detailed"]),
  forceRegenerate: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const body = await request.json();
    const { level, forceRegenerate } = requestSchema.parse(body);

    const doc = await prisma.document.findFirst({
      where: { id, userId: user.id },
      select: { id: true, title: true, originalFilename: true },
    });

    if (!doc) {
      return errorResponse(new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404));
    }

    // Check if we already have a persisted explanation cached for this reading level
    const activeRun = await prisma.analysisRun.findFirst({
      where: { documentId: id, isActive: true },
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          where: { category: "CONCEPT_EXPLANATION" },
          orderBy: { orderIndex: "asc" },
          take: 1,
        },
      },
    });

    const explanationItem = activeRun?.items[0] ?? null;
    const existingMeta = parseMeta(explanationItem?.metadataJson);
    const cachedByLevel = (existingMeta.readingLevels ?? {}) as Partial<
      Record<ReadingLevel, ReadingLevelExplanation>
    >;

    if (!forceRegenerate && cachedByLevel[level]) {
      return okResponse({
        explanation: cachedByLevel[level],
        cached: true,
        metrics: null,
      });
    }

    const result = await generateForDocument<ReadingLevelExplanation>(id, {
      operation: `explanation:${level}`,
      systemInstruction: buildReadingLevelSystemPrompt(level),
      prompt: `Generate a "${level}" reading-level explanation strictly grounded in this source document ("${doc.title}").`,
      responseSchema: ReadingLevelExplanationGeminiSchema,
      zodSchema: ReadingLevelExplanationZodSchema,
      temperature: level === "simple" ? 0.25 : 0.15,
      mockResponse: buildMockReadingLevelExplanation(level, doc.title),
    });

    // Persist generated level cleanly in DB so future switches are fast
    const updatedLevels: Partial<Record<ReadingLevel, ReadingLevelExplanation>> = {
      ...cachedByLevel,
      [level]: result.data,
    };

    if (activeRun && explanationItem) {
      await prisma.extractedItem.update({
        where: { id: explanationItem.id },
        data: {
          metadataJson: JSON.stringify({
            ...existingMeta,
            readingLevels: updatedLevels,
          }),
        },
      });
    } else if (activeRun) {
      await prisma.extractedItem.create({
        data: {
          analysisRunId: activeRun.id,
          category: "CONCEPT_EXPLANATION",
          title: "Simplified Explanation",
          content: result.data.overview,
          simplifiedAnalogy: result.data.analogy,
          importance: 3,
          orderIndex: 0,
          metadataJson: JSON.stringify({
            whyItMatters: result.data.whyItMatters,
            prerequisiteTerms: result.data.prerequisiteTerms,
            readingLevels: updatedLevels,
          }),
        },
      });
    }

    return okResponse({
      explanation: result.data,
      cached: false,
      metrics: {
        latencyMs: result.metrics.latencyMs,
        totalTokens: result.metrics.usage.totalTokens,
        routePath: result.metrics.routePath,
        mode: result.metrics.mode,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

function parseMeta(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}
