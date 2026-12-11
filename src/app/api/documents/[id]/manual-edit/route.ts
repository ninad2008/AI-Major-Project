import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { createProcessingJob, enqueuePipelineJob, getJobSnapshot } from "@/lib/pipeline/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const manualEditSchema = z.object({
  manualNotes: z.string().max(40_000).optional(),
  unitEdits: z
    .array(
      z.object({
        unitIndex: z.number().int().min(1),
        textContent: z.string().max(40_000),
      })
    )
    .optional(),
  reanalyze: z.boolean().optional().default(false),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const body = await request.json();
    const parsed = manualEditSchema.parse(body);

    const doc = await prisma.document.findFirst({
      where: { id, userId: user.id },
      include: { sourceUnits: { orderBy: { unitIndex: "asc" } } },
    });

    if (!doc) {
      throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
    }

    const trimmedNotes = parsed.manualNotes?.trim() ?? null;

    await prisma.$transaction(async (tx) => {
      if (parsed.unitEdits && parsed.unitEdits.length > 0) {
        for (const edit of parsed.unitEdits) {
          const existing = doc.sourceUnits.find((u) => u.unitIndex === edit.unitIndex);
          if (existing) {
            await tx.sourceUnit.update({
              where: { id: existing.id },
              data: { textContent: edit.textContent },
            });
          } else {
            await tx.sourceUnit.create({
              data: {
                documentId: id,
                unitIndex: edit.unitIndex,
                unitLabel: `Manual Section ${edit.unitIndex}`,
                textContent: edit.textContent,
              },
            });
          }
        }
      }

      const hasManualContent =
        Boolean(trimmedNotes && trimmedNotes.length > 0) ||
        Boolean(parsed.unitEdits?.some((e) => e.textContent.trim().length > 0));

      await tx.document.update({
        where: { id },
        data: {
          manualNotes: trimmedNotes,
          ...(hasManualContent && doc.qualityRating === "POOR"
            ? { qualityRating: "PARTIALLY_READABLE" }
            : {}),
        },
      });
    });

    let triggeredJob = null;
    if (parsed.reanalyze) {
      const createdJob = await createProcessingJob(id);
      // Mark PARSE as already succeeded so the pipeline uses the user's manual edits directly
      await prisma.processingStep.update({
        where: { jobId_stepKey: { jobId: createdJob.id, stepKey: "PARSE" } },
        data: {
          status: "SUCCEEDED",
          routePath: "text",
          completedAt: new Date(),
        },
      });
      await prisma.processingJob.update({
        where: { id: createdJob.id },
        data: {
          routePath: "text",
          routeReason: "Using manually edited transcript and notes.",
        },
      });
      enqueuePipelineJob(createdJob.id);
      triggeredJob = await getJobSnapshot(createdJob.id);
    }

    return okResponse({
      documentId: id,
      manualNotes: trimmedNotes,
      job: triggeredJob,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
