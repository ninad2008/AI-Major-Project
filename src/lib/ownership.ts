import "server-only";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { deleteDocumentStorage } from "@/lib/storage";

export async function assertDocumentOwnedByUser(
  documentId: string,
  userId: string,
  db: PrismaClient = prisma
): Promise<void> {
  const doc = await db.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true },
  });
  if (!doc) {
    throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
  }
}

export async function assertJobOwnedByUser(
  jobId: string,
  userId: string,
  db: PrismaClient = prisma
): Promise<{ jobId: string; documentId: string }> {
  const job = await db.processingJob.findFirst({
    where: {
      id: jobId,
      document: { userId },
    },
    select: { id: true, documentId: true },
  });
  if (!job) {
    throw new AppError("JOB_NOT_FOUND", "Processing job not found.", 404);
  }
  return { jobId: job.id, documentId: job.documentId };
}

/**
 * Permanently deletes all documents owned by a user, including:
 * - Original uploaded files & extracted embedded images on disk
 * - All SQLite Document rows (cascading SourceUnits, Jobs, Steps, Citations, AnalysisRuns, Chats)
 * - User's AutomationRun logs
 */
export async function deleteAllDocumentsForUser(
  userId: string,
  db: PrismaClient = prisma
): Promise<{ deletedDocuments: number; deletedFilesCount: number }> {
  const docs = await db.document.findMany({
    where: { userId },
    select: { id: true },
  });

  let deletedFilesCount = 0;
  for (const doc of docs) {
    try {
      await deleteDocumentStorage(doc.id);
      deletedFilesCount += 1;
    } catch {
      // Continue deleting remaining storage folders even if one was already removed
    }
  }

  const [docDel] = await db.$transaction([
    db.document.deleteMany({ where: { userId } }),
    db.automationRun.deleteMany({ where: { userId } }),
    db.promptLabRun.deleteMany({ where: { userId } }),
  ]);

  return {
    deletedDocuments: docDel.count,
    deletedFilesCount,
  };
}

/**
 * Permanently deletes a user's files, documents, collections, sessions, and User account record.
 */
export async function deleteUserAccountCompletely(
  userId: string,
  db: PrismaClient = prisma
): Promise<{ deletedDocuments: number }> {
  const { deletedDocuments } = await deleteAllDocumentsForUser(userId, db);
  await db.user.delete({ where: { id: userId } });
  return { deletedDocuments };
}
