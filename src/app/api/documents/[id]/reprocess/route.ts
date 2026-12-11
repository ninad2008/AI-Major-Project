import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { createProcessingJob, enqueuePipelineJob } from "@/lib/pipeline/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reprocessSchema = z.object({
  forceVision: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const { forceVision } = reprocessSchema.parse(body);

    const doc = await prisma.document.findFirst({
      where: { id, userId: user.id },
      select: { id: true, type: true, storagePath: true },
    });

    if (!doc) {
      throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
    }

    if (forceVision) {
      await prisma.document.update({
        where: { id },
        data: {
          requiresVisionOcr: true,
          status: "UPLOADED",
          errorMessage: null,
        },
      });
    } else {
      await prisma.document.update({
        where: { id },
        data: { status: "UPLOADED", errorMessage: null },
      });
    }

    const job = await createProcessingJob(id);
    enqueuePipelineJob(job.id);

    return okResponse(job, 202);
  } catch (error) {
    return errorResponse(error);
  }
}
