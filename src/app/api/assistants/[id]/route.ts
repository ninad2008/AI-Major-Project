import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { isEnvVarSet } from "@/lib/prompt-lab/assistants";
import { isAiMockMode } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchAssistantSchema = z.object({
  enabled: z.boolean().optional(),
  name: z.string().trim().min(2).max(80).optional(),
  strengths: z.string().trim().min(4).max(300).optional(),
  limitations: z.string().trim().min(4).max(300).optional(),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchAssistantSchema.parse(body);

    const existing = await prisma.assistantProfile.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError("ASSISTANT_NOT_FOUND", "Assistant profile not found.", 404);
    }

    const updated = await prisma.assistantProfile.update({
      where: { id },
      data: parsed,
    });

    return okResponse({
      ...updated,
      envKeyConfigured: isAiMockMode() || isEnvVarSet(updated.apiKeyEnvVar),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const existing = await prisma.assistantProfile.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError("ASSISTANT_NOT_FOUND", "Assistant profile not found.", 404);
    }
    if (existing.isBuiltIn) {
      throw new AppError(
        "CANNOT_DELETE_BUILTIN",
        "Built-in assistant profiles can be disabled rather than deleted.",
        400
      );
    }

    await prisma.assistantProfile.delete({ where: { id } });
    return okResponse({ id, deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
