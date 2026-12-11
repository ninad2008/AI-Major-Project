import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerEnv } from "@/lib/env";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { validateFileMetadata, verifyMagicBytes } from "@/lib/upload-validation";
import { deleteDocumentStorage, saveOriginalFile } from "@/lib/storage";
import { createProcessingJob, enqueuePipelineJob } from "@/lib/pipeline/runner";
import { requireAuthUser } from "@/lib/auth-session";
import { sanitizeUploadFilename } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const existing = await prisma.document.findFirst({
      where: { id, userId: user.id },
      select: { id: true, title: true },
    });

    if (!existing) {
      throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
    }

    const formData = await request.formData();
    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new AppError("MISSING_FILE", "Please choose a replacement file to upload.", 400);
    }

    const sanitizedFilename = sanitizeUploadFilename(fileEntry.name);
    const { MAX_UPLOAD_SIZE_MB } = getServerEnv();
    const maxBytes = MAX_UPLOAD_SIZE_MB * 1024 * 1024;

    const metaCheck = validateFileMetadata(
      { name: sanitizedFilename, size: fileEntry.size, type: fileEntry.type },
      maxBytes
    );
    if (!metaCheck.ok) {
      throw new AppError("INVALID_FILE", metaCheck.error, 400);
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const sigCheck = verifyMagicBytes(buffer, metaCheck.format, metaCheck.extension);
    if (!sigCheck.ok) {
      throw new AppError("INVALID_FILE_SIGNATURE", sigCheck.error, 400);
    }

    await deleteDocumentStorage(id).catch(() => {});
    const storagePath = await saveOriginalFile(id, metaCheck.extension, buffer);

    const updatedDoc = await prisma.document.update({
      where: { id },
      data: {
        originalFilename: sanitizedFilename,
        mimeType: metaCheck.normalizedMime,
        type: metaCheck.format,
        sizeBytes: buffer.length,
        storagePath,
        requiresVisionOcr: false,
        scanQuality: null,
        qualityRating: null,
        diagnosticsJson: null,
        status: "UPLOADED",
        errorMessage: null,
      },
    });

    const job = await createProcessingJob(id);
    enqueuePipelineJob(job.id);

    return okResponse({ document: updatedDoc, job }, 202);
  } catch (error) {
    return errorResponse(error);
  }
}
