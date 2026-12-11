import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ratingSchema = z.object({
  rating: z.number().int().min(1).max(5),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const body = await request.json();
    const { rating } = ratingSchema.parse(body);

    const existing = await prisma.promptLabRun.findFirst({
      where: { id, document: { userId: user.id } },
      select: { id: true },
    });
    if (!existing) {
      throw new AppError("RUN_NOT_FOUND", "Prompt Lab run not found.", 404);
    }

    const updated = await prisma.promptLabRun.update({
      where: { id },
      data: { userRating: rating },
      select: { id: true, userRating: true },
    });

    return okResponse(updated);
  } catch (error) {
    return errorResponse(error);
  }
}
