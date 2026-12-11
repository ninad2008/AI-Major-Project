import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { deleteDocumentStorage } from "@/lib/storage";
import { requireAuthUser } from "@/lib/auth-session";
import { sanitizeDocumentTitle } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateDocumentSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  collectionId: z.string().trim().nullable().optional(),
});

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const document = await prisma.document.findFirst({
      where: { id, userId: user.id },
      include: {
        collection: { select: { id: true, name: true, color: true } },
        sourceUnits: { orderBy: { unitIndex: "asc" } },
        embeddedAssets: { orderBy: { createdAt: "asc" } },
      },
    });

    if (!document) {
      throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
    }

    return okResponse({
      ...document,
      metadata: document.metadataJson ? JSON.parse(document.metadataJson) : null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateDocumentSchema.parse(body);

    const existing = await prisma.document.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });
    if (!existing) {
      throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
    }

    if (parsed.collectionId) {
      const col = await prisma.collection.findFirst({
        where: { id: parsed.collectionId, userId: user.id },
        select: { id: true },
      });
      if (!col) {
        throw new AppError("COLLECTION_NOT_FOUND", "Collection not found.", 404);
      }
    }

    const updated = await prisma.document.update({
      where: { id },
      data: {
        ...(parsed.title !== undefined ? { title: sanitizeDocumentTitle(parsed.title) } : {}),
        ...(parsed.collectionId !== undefined ? { collectionId: parsed.collectionId } : {}),
      },
      include: {
        collection: { select: { id: true, name: true, color: true } },
      },
    });

    return okResponse(updated);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const existing = await prisma.document.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    });

    if (!existing) {
      throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
    }

    await prisma.document.delete({ where: { id } });
    await deleteDocumentStorage(id);

    return okResponse({ id, deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
