import path from "node:path";
import JSZip from "jszip";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { deleteDocumentStorage } from "@/lib/storage";
import { serializeMasterCsv } from "@/lib/automation/spreadsheet";
import { sanitizeFolderSegment } from "@/lib/automation/outputs-fs";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import type { MasterSpreadsheetRow } from "@/lib/automation/types";

export const dynamic = "force-dynamic";

const BulkSchema = z.object({
  action: z.enum(["delete", "export"]),
  documentIds: z.array(z.string().min(1)).min(1).max(100),
});

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const raw = await request.json().catch(() => null);
    const parsed = BulkSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError(
        "INVALID_BULK_REQUEST",
        "Provide action (delete|export) and documentIds.",
        400
      );
    }

    const { action, documentIds } = parsed.data;

    if (action === "delete") {
      const owned = await prisma.document.findMany({
        where: { id: { in: documentIds }, userId: user.id },
        select: { id: true },
      });
      const ownedIds = owned.map((d) => d.id);

      const deleted = await prisma.document.deleteMany({
        where: { id: { in: ownedIds }, userId: user.id },
      });

      await Promise.all(
        ownedIds.map((docId) => deleteDocumentStorage(docId).catch(() => undefined))
      );

      return NextResponse.json({
        deletedCount: deleted.count,
        deletedIds: ownedIds,
      });
    }

    // Bulk export selected documents owned by the user as a single organized ZIP archive
    const docs = await prisma.document.findMany({
      where: { id: { in: documentIds }, userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        collection: { select: { name: true } },
        citations: { select: { verificationStatus: true } },
        processingJobs: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { steps: true },
        },
      },
    });

    if (docs.length === 0) {
      throw new AppError("NO_DOCUMENTS_FOUND", "No matching documents found to export.", 404);
    }

    const zip = new JSZip();
    const csvRows: MasterSpreadsheetRow[] = [];

    for (const doc of docs) {
      const latestJob = doc.processingJobs[0];
      const sum = safeParse<DocumentSummarisationOutput | null>(
        latestJob?.steps.find((s) => s.stepKey === "SUMMARISATION")?.outputJson,
        null
      );
      const ext = safeParse<InformationExtractionOutput | null>(
        latestJob?.steps.find((s) => s.stepKey === "INFORMATION_EXTRACTION")?.outputJson,
        null
      );

      const folder = sanitizeFolderSegment(
        `${doc.collection?.name ?? "Library"}-${path.basename(doc.originalFilename, path.extname(doc.originalFilename))}`,
        doc.id
      );

      const summaryMd = [
        `# ${doc.title}`,
        "",
        `- **Filename:** ${doc.originalFilename}`,
        `- **Type:** ${doc.type}`,
        `- **Quality:** ${doc.qualityRating ?? "N/A"}`,
        "",
        "## Summary",
        sum?.shortSummary ?? "No summary available.",
        "",
        "## Detailed Summary",
        sum?.detailedSummary ?? "No detailed summary available.",
      ].join("\n");

      const keyPointsMd = [
        `# Key Points — ${doc.title}`,
        "",
        ...(sum?.keyPoints ?? []).map(
          (kp, idx) =>
            `${idx + 1}. **${kp.title}** — ${kp.detail} _(${kp.sourceReference?.location ?? "Source"})_`
        ),
      ].join("\n");

      zip.file(`${folder}/summary.md`, summaryMd + "\n");
      zip.file(`${folder}/key_points.md`, keyPointsMd + "\n");
      zip.file(
        `${folder}/extracted.json`,
        JSON.stringify(
          {
            documentId: doc.id,
            title: doc.title,
            filename: doc.originalFilename,
            type: doc.type,
            summarisation: sum,
            informationExtraction: ext,
          },
          null,
          2
        ) + "\n"
      );

      const verifiedCount = doc.citations.filter((c) => c.verificationStatus === "VERIFIED").length;
      csvRows.push({
        filename: doc.originalFilename,
        type: doc.type,
        date: doc.createdAt.toISOString().slice(0, 10),
        summary: sum?.shortSummary ?? "Summary not available.",
        keyDates: (ext?.dates ?? []).map((d) => `${d.dateText}: ${d.event}`).join("; ") || "None",
        deadlines:
          (ext?.deadlines ?? []).map((d) => `${d.deliverable} (${d.dueDate})`).join("; ") || "None",
        confidence: doc.qualityRating ?? "N/A",
        verificationStatus: `${verifiedCount}/${doc.citations.length} verified`,
      });
    }

    zip.file("selected-documents-index.csv", serializeMasterCsv(csvRows));
    const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="studylens-export-${docs.length}-docs.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
