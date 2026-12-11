import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { assertJobOwnedByUser } from "@/lib/ownership";
import { enqueueStepRetry, getJobSnapshot } from "@/lib/pipeline/runner";
import { JOB_STEP_ORDER, type JobStepKeyValue } from "@/lib/pipeline/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string; stepKey: string }> }
) {
  try {
    const user = await requireAuthUser();
    const { id, stepKey } = await context.params;
    await assertJobOwnedByUser(id, user.id);
    const normalizedStep = stepKey.toUpperCase() as JobStepKeyValue;

    if (!JOB_STEP_ORDER.includes(normalizedStep)) {
      throw new AppError(
        "INVALID_STEP_KEY",
        `Unknown step "${stepKey}". Valid steps: ${JOB_STEP_ORDER.join(", ")}.`,
        400
      );
    }

    const job = await prisma.processingJob.findUnique({
      where: { id },
      include: { steps: true },
    });

    if (!job) {
      throw new AppError("JOB_NOT_FOUND", "Processing job not found.", 404);
    }

    if (normalizedStep !== "PARSE") {
      const parseStep = job.steps.find((s) => s.stepKey === "PARSE");
      if (!parseStep || parseStep.status !== "SUCCEEDED") {
        throw new AppError(
          "PARSE_REQUIRED",
          "Parse step must succeed before retrying an AI prompt step. Retry Parse first.",
          409
        );
      }
    }

    const nextStage =
      normalizedStep === "PARSE"
        ? "PARSING"
        : normalizedStep === "INFORMATION_EXTRACTION"
          ? "EXTRACTING"
          : "ANALYZING";

    await prisma.$transaction([
      prisma.processingStep.update({
        where: { jobId_stepKey: { jobId: id, stepKey: normalizedStep } },
        data: {
          status: "PENDING",
          errorCode: null,
          errorMessage: null,
          completedAt: null,
        },
      }),
      prisma.processingJob.update({
        where: { id },
        data: {
          status: nextStage,
          completedAt: null,
        },
      }),
    ]);

    enqueueStepRetry(id, normalizedStep);
    const snapshot = await getJobSnapshot(id);

    return okResponse(snapshot, 202);
  } catch (error) {
    return errorResponse(error);
  }
}
