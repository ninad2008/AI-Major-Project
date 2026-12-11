import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requirePageUser } from "@/lib/auth-session";
import { getJobSnapshot } from "@/lib/pipeline/runner";
import type { ReadingLevel, ReadingLevelExplanation } from "@/lib/prompts/reading-level";
import { normalizeDbVerificationStatus, type ItemVerificationStatus } from "@/lib/verification";
import { parseDiagnosticsJson } from "@/lib/document-quality";
import { DocumentResultsWorkspace } from "@/components/workspace/document-results-workspace";

export const metadata: Metadata = {
  title: "Document Results",
};

export const dynamic = "force-dynamic";

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export default async function DocumentResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageUser(`/documents/${id}`);

  const doc = await prisma.document.findFirst({
    where: { id, userId: user.id },
    include: {
      collection: { select: { id: true, name: true, color: true } },
      processingJobs: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true },
      },
      sourceUnits: {
        orderBy: { unitIndex: "asc" },
      },
      citations: {
        where: { itemKey: { not: null } },
        select: {
          itemKey: true,
          verificationStatus: true,
        },
      },
      analysisRuns: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          items: {
            where: { category: "CONCEPT_EXPLANATION" },
            orderBy: { orderIndex: "asc" },
            take: 1,
          },
        },
      },
    },
  });

  if (!doc) {
    notFound();
  }

  const latestJobId = doc.processingJobs[0]?.id;
  const latestJob = latestJobId ? await getJobSnapshot(latestJobId) : null;

  const explanationItem = doc.analysisRuns[0]?.items[0] ?? null;
  const explanationMeta = parseJsonObject(explanationItem?.metadataJson);
  const initialExplanationsByLevel = (explanationMeta?.readingLevels ?? {}) as Partial<
    Record<ReadingLevel, ReadingLevelExplanation>
  >;

  const initialVerifications: Record<string, ItemVerificationStatus> = {};
  for (const citation of doc.citations) {
    if (citation.itemKey) {
      initialVerifications[citation.itemKey] = normalizeDbVerificationStatus(
        citation.verificationStatus
      );
    }
  }

  const units = doc.sourceUnits.map((unit) => ({
    id: unit.id,
    unitIndex: unit.unitIndex,
    unitLabel: unit.unitLabel,
    textContent: unit.textContent,
    htmlContent: unit.htmlContent,
    metadata: parseJsonObject(unit.metadataJson),
  }));

  return (
    <Suspense fallback={null}>
      <DocumentResultsWorkspace
        document={{
          id: doc.id,
          title: doc.title,
          originalFilename: doc.originalFilename,
          type: doc.type,
          sizeBytes: doc.sizeBytes,
          pageCount: doc.pageCount,
          requiresVisionOcr: doc.requiresVisionOcr,
          scanQuality: doc.scanQuality,
          qualityRating: doc.qualityRating,
          diagnostics: parseDiagnosticsJson(doc.diagnosticsJson),
          manualNotes: doc.manualNotes,
          collection: doc.collection,
        }}
        units={units}
        initialJob={latestJob}
        initialExplanationsByLevel={initialExplanationsByLevel}
        initialVerifications={initialVerifications}
      />
    </Suspense>
  );
}
