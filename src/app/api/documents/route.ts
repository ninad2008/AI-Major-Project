import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getServerEnv } from "@/lib/env";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import {
  deriveDefaultTitle,
  validateFileMetadata,
  verifyMagicBytes,
} from "@/lib/upload-validation";
import { deleteDocumentStorage, saveOriginalFile } from "@/lib/storage";
import { createProcessingJob, enqueuePipelineJob } from "@/lib/pipeline/runner";
import { requireAuthUser } from "@/lib/auth-session";
import { sanitizeDocumentTitle, sanitizeUploadFilename } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const type = searchParams.get("type")?.trim();
    const status = searchParams.get("status")?.trim();
    const collectionId = searchParams.get("collectionId")?.trim();
    const ocrOnly = searchParams.get("requiresVisionOcr");

    const where: Prisma.DocumentWhereInput = { userId: user.id };
    if (q) {
      where.OR = [{ title: { contains: q } }, { originalFilename: { contains: q } }];
    }
    if (type && ["PDF", "DOCX", "PPTX", "IMAGE"].includes(type)) {
      where.type = type as "PDF" | "DOCX" | "PPTX" | "IMAGE";
    }
    if (
      status &&
      ["UPLOADED", "PARSING", "PARSED", "ANALYZING", "READY", "FAILED"].includes(status)
    ) {
      where.status = status as "UPLOADED" | "PARSING" | "PARSED" | "ANALYZING" | "READY" | "FAILED";
    }
    if (collectionId) {
      where.collectionId = collectionId;
    }
    if (ocrOnly === "true") {
      where.requiresVisionOcr = true;
    }

    const documents = await prisma.document.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        collection: {
          select: { id: true, name: true, color: true },
        },
        processingJobs: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            hasPartialFailure: true,
            routePath: true,
          },
        },
        _count: {
          select: {
            sourceUnits: true,
            embeddedAssets: true,
            citations: true,
          },
        },
      },
    });

    const formatted = documents.map((doc) => ({
      ...doc,
      latestJob: doc.processingJobs[0] ?? null,
      metadata: doc.metadataJson ? safeParseJson(doc.metadataJson) : null,
    }));

    return okResponse(formatted);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  let createdDocId: string | null = null;

  try {
    const user = await requireAuthUser();
    const formData = await request.formData();
    const fileEntry = formData.get("file");

    if (!(fileEntry instanceof File)) {
      throw new AppError("MISSING_FILE", "A file field is required.", 400);
    }

    const sanitizedFilename = sanitizeUploadFilename(fileEntry.name);
    const { MAX_UPLOAD_SIZE_MB } = getServerEnv();
    const maxBytes = MAX_UPLOAD_SIZE_MB * 1024 * 1024;

    const metaValidation = validateFileMetadata(
      {
        name: sanitizedFilename,
        size: fileEntry.size,
        type: fileEntry.type,
      },
      maxBytes
    );

    if (!metaValidation.ok) {
      throw new AppError("INVALID_FILE", metaValidation.error, 400);
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const sigValidation = verifyMagicBytes(buffer, metaValidation.format, metaValidation.extension);
    if (!sigValidation.ok) {
      throw new AppError("INVALID_FILE_SIGNATURE", sigValidation.error, 400);
    }

    const customTitleRaw = formData.get("title");
    const title = sanitizeDocumentTitle(
      typeof customTitleRaw === "string" && customTitleRaw.trim().length > 0
        ? customTitleRaw
        : deriveDefaultTitle(sanitizedFilename),
      deriveDefaultTitle(sanitizedFilename)
    );

    const collectionIdRaw = formData.get("collectionId");
    const collectionId =
      typeof collectionIdRaw === "string" && collectionIdRaw.trim().length > 0
        ? collectionIdRaw.trim()
        : null;

    if (collectionId) {
      const exists = await prisma.collection.findFirst({
        where: { id: collectionId, userId: user.id },
        select: { id: true },
      });
      if (!exists) {
        throw new AppError(
          "COLLECTION_NOT_FOUND",
          "Selected course collection was not found.",
          404
        );
      }
    }

    // 1. Create Document record scoped to authenticated user
    const initialDoc = await prisma.document.create({
      data: {
        userId: user.id,
        title,
        originalFilename: sanitizedFilename,
        mimeType: metaValidation.normalizedMime,
        type: metaValidation.format,
        sizeBytes: buffer.length,
        storagePath: "pending",
        status: "UPLOADED",
        collectionId,
      },
    });
    createdDocId = initialDoc.id;

    // 2. Save binary file to secure local storage
    const storagePath = await saveOriginalFile(initialDoc.id, metaValidation.extension, buffer);

    const savedDoc = await prisma.document.update({
      where: { id: initialDoc.id },
      data: { storagePath },
      include: {
        collection: {
          select: { id: true, name: true, color: true },
        },
        _count: {
          select: {
            sourceUnits: true,
            embeddedAssets: true,
            citations: true,
          },
        },
      },
    });

    // 3. Create queued ProcessingJob and enqueue background execution immediately
    const job = await createProcessingJob(savedDoc.id);
    enqueuePipelineJob(job.id);

    return okResponse(
      {
        ...savedDoc,
        job,
      },
      201
    );
  } catch (error) {
    if (createdDocId) {
      await prisma.document.delete({ where: { id: createdDocId } }).catch(() => {});
      await deleteDocumentStorage(createdDocId).catch(() => {});
    }

    if (error instanceof AppError) {
      return errorResponse(error);
    }

    return errorResponse(
      new AppError(
        "DOCUMENT_UPLOAD_FAILED",
        error instanceof Error ? error.message : "Failed to accept uploaded file.",
        500
      )
    );
  }
}

function safeParseJson(raw: string): Record<string, unknown> | null {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}
