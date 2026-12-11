import path from "node:path";
import JSZip from "jszip";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { serializeMasterCsv } from "@/lib/automation/spreadsheet";
import { sanitizeFolderSegment } from "@/lib/automation/outputs-fs";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import type { MasterSpreadsheetRow } from "@/lib/automation/types";

export const dynamic = "force-dynamic";

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function GET() {
  try {
    const user = await requireAuthUser();

    const [collections, docs] = await Promise.all([
      prisma.collection.findMany({
        where: { userId: user.id },
        orderBy: { name: "asc" },
      }),
      prisma.document.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        include: {
          collection: { select: { name: true } },
          citations: true,
          processingJobs: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: { steps: true },
          },
        },
      }),
    ]);

    const zip = new JSZip();
    zip.file(
      "account-profile.json",
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            preferredModel: user.preferredModel,
            defaultReadingLevel: user.defaultReadingLevel,
          },
          collectionCount: collections.length,
          documentCount: docs.length,
        },
        null,
        2
      ) + "\n"
    );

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

      const folder = `documents/${sanitizeFolderSegment(
        path.basename(doc.originalFilename, path.extname(doc.originalFilename)),
        doc.id
      )}-${doc.id.slice(-6)}`;

      zip.file(
        `${folder}/extracted.json`,
        JSON.stringify(
          {
            id: doc.id,
            title: doc.title,
            originalFilename: doc.originalFilename,
            type: doc.type,
            course: doc.collection?.name ?? null,
            qualityRating: doc.qualityRating,
            tags: safeParse<string[]>(doc.tagsJson, []),
            summarisation: sum,
            informationExtraction: ext,
            citations: doc.citations.map((c) => ({
              pageNumber: c.pageNumber,
              quote: c.quote,
              confidence: c.confidence,
              verificationStatus: c.verificationStatus,
            })),
          },
          null,
          2
        ) + "\n"
      );

      if (sum) {
        zip.file(
          `${folder}/summary.md`,
          `# ${doc.title}\n\n## Summary\n${sum.shortSummary}\n\n## Detailed Summary\n${sum.detailedSummary}\n`
        );
      }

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

    zip.file("documents-index.csv", serializeMasterCsv(csvRows));

    const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    const stamp = new Date().toISOString().slice(0, 10);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="studylens-my-data-${stamp}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
