import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { normalizeTags } from "@/lib/library/query";

export const dynamic = "force-dynamic";

const UpdateTagsSchema = z.object({
  tags: z.array(z.string().max(40)).max(20).optional(),
  collectionId: z.string().nullable().optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const raw = await request.json().catch(() => null);
    const parsed = UpdateTagsSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError("INVALID_TAGS", "Provide a valid tags array or collectionId.", 400);
    }

    const exists = await prisma.document.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!exists) {
      throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
    }

    const normalized = parsed.data.tags ? normalizeTags(parsed.data.tags) : undefined;

    const updated = await prisma.document.update({
      where: { id },
      data: {
        ...(normalized !== undefined ? { tagsJson: JSON.stringify(normalized) } : {}),
        ...(parsed.data.collectionId !== undefined
          ? { collectionId: parsed.data.collectionId }
          : {}),
      },
      include: {
        collection: { select: { id: true, name: true, color: true } },
      },
    });

    return NextResponse.json({
      id: updated.id,
      tags: normalized ?? JSON.parse(updated.tagsJson || "[]"),
      collection: updated.collection,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
