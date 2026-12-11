import "server-only";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { DocumentQualityRating } from "@/lib/document-quality";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import type {
  DashboardReviewItem,
  DashboardSummaryDTO,
  LibraryCollectionOption,
  LibraryDocumentDTO,
  LibraryQueryFilters,
} from "@/lib/library/types";

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const cleaned = raw.trim().replace(/\s+/g, " ").slice(0, 32);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out.slice(0, 12);
}

interface SearchSegment {
  label: string;
  text: string;
}

function buildSearchSegments(params: {
  title: string;
  filename: string;
  collectionName?: string | null;
  tags: string[];
  summarisation: DocumentSummarisationOutput | null;
  extraction: InformationExtractionOutput | null;
}): SearchSegment[] {
  const segs: SearchSegment[] = [
    { label: "Title", text: params.title },
    { label: "Filename", text: params.filename },
  ];

  if (params.collectionName) {
    segs.push({ label: "Course", text: params.collectionName });
  }
  if (params.tags.length > 0) {
    segs.push({ label: "Tags", text: params.tags.join(", ") });
  }

  const s = params.summarisation;
  if (s) {
    if (s.shortSummary) segs.push({ label: "Summary", text: s.shortSummary });
    if (s.detailedSummary) segs.push({ label: "Detailed Summary", text: s.detailedSummary });
    for (const kp of s.keyPoints ?? []) {
      segs.push({ label: "Key Point", text: `${kp.title}: ${kp.detail}` });
    }
    if (s.firstYearExplanation?.overview) {
      segs.push({ label: "Simplified", text: s.firstYearExplanation.overview });
    }
  }

  const e = params.extraction;
  if (e) {
    for (const d of e.dates ?? []) {
      segs.push({ label: "Date", text: `${d.dateText} — ${d.event}` });
    }
    for (const d of e.deadlines ?? []) {
      segs.push({
        label: "Deadline",
        text: `${d.deliverable} (${d.dueDate}, ${d.weightOrPenalty})`,
      });
    }
    for (const n of e.names ?? []) {
      segs.push({ label: "Person", text: `${n.name} (${n.roleOrContext})` });
    }
    for (const def of e.definitions ?? []) {
      segs.push({ label: "Definition", text: `${def.term}: ${def.definition}` });
    }
    for (const f of e.formulas ?? []) {
      segs.push({ label: "Formula", text: `${f.name}: ${f.expression} ${f.variables}` });
    }
    for (const g of e.gradingCriteria ?? []) {
      segs.push({ label: "Grading", text: `${g.component} (${g.weight}): ${g.description}` });
    }
    for (const a of e.actionItems ?? []) {
      segs.push({ label: "Action Item", text: `${a.action} (${a.dueReference})` });
    }
  }

  return segs;
}

function findMatchSnippet(segments: SearchSegment[], query: string): string | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;

  for (const seg of segments) {
    const idx = seg.text.toLowerCase().indexOf(needle);
    if (idx !== -1) {
      const start = Math.max(0, idx - 36);
      const end = Math.min(seg.text.length, idx + needle.length + 72);
      const prefix = start > 0 ? "…" : "";
      const suffix = end < seg.text.length ? "…" : "";
      return `${seg.label}: ${prefix}${seg.text.slice(start, end).trim()}${suffix}`;
    }
  }

  // Fallback multi-token match across all segments
  const tokens = needle.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length > 1) {
    const combined = segments
      .map((s) => s.text)
      .join(" ")
      .toLowerCase();
    if (tokens.every((t) => combined.includes(t))) {
      const firstSeg = segments.find((s) => s.text.toLowerCase().includes(tokens[0]));
      if (firstSeg) {
        return `${firstSeg.label}: ${firstSeg.text.slice(0, 110)}${firstSeg.text.length > 110 ? "…" : ""}`;
      }
      return "Matched across document metadata and extracted content";
    }
  }

  return null;
}

export async function listLibraryCollections(
  db: PrismaClient = prisma,
  userId?: string
): Promise<LibraryCollectionOption[]> {
  const rows = await db.collection.findMany({
    where: userId ? { userId } : undefined,
    orderBy: { name: "asc" },
    include: { _count: { select: { documents: true } } },
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    documentCount: c._count.documents,
  }));
}

export async function listLibraryDocuments(
  filters: LibraryQueryFilters = {},
  db: PrismaClient = prisma,
  userId?: string
): Promise<{
  documents: LibraryDocumentDTO[];
  allTags: string[];
  collections: LibraryCollectionOption[];
}> {
  const now = Date.now();
  let dateThreshold: Date | undefined;
  if (filters.dateRange === "24H") dateThreshold = new Date(now - 24 * 60 * 60 * 1000);
  else if (filters.dateRange === "7D") dateThreshold = new Date(now - 7 * 24 * 60 * 60 * 1000);
  else if (filters.dateRange === "30D") dateThreshold = new Date(now - 30 * 24 * 60 * 60 * 1000);

  const [rawDocs, collections] = await Promise.all([
    db.document.findMany({
      where: {
        ...(userId ? { userId } : {}),
        ...(filters.type && filters.type !== "ALL"
          ? { type: filters.type as "PDF" | "DOCX" | "PPTX" | "IMAGE" }
          : {}),
        ...(filters.course && filters.course !== "ALL"
          ? filters.course === "UNASSIGNED"
            ? { collectionId: null }
            : { collectionId: filters.course }
          : {}),
        ...(filters.quality && filters.quality !== "ALL"
          ? { qualityRating: filters.quality as DocumentQualityRating }
          : {}),
        ...(dateThreshold ? { createdAt: { gte: dateThreshold } } : {}),
      },
      orderBy:
        filters.sort === "oldest"
          ? { createdAt: "asc" }
          : filters.sort === "title"
            ? { title: "asc" }
            : { createdAt: "desc" },
      include: {
        collection: { select: { id: true, name: true, color: true } },
        citations: { select: { verificationStatus: true } },
        processingJobs: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            steps: {
              where: { stepKey: { in: ["SUMMARISATION", "INFORMATION_EXTRACTION"] } },
              select: { stepKey: true, outputJson: true },
            },
          },
        },
        _count: {
          select: { sourceUnits: true, embeddedAssets: true },
        },
      },
    }),
    listLibraryCollections(db, userId),
  ]);

  const tagSet = new Set<string>();
  const query = filters.q?.trim() ?? "";
  const tagFilter = filters.tag?.trim().toLowerCase() ?? "";

  const mapped: LibraryDocumentDTO[] = [];

  for (const doc of rawDocs) {
    const tags = normalizeTags(safeJsonParse<string[]>(doc.tagsJson, []));
    tags.forEach((t) => tagSet.add(t));

    if (tagFilter && tagFilter !== "all" && !tags.some((t) => t.toLowerCase() === tagFilter)) {
      continue;
    }

    const latestJob = doc.processingJobs[0];
    const sumStep = latestJob?.steps.find((s) => s.stepKey === "SUMMARISATION");
    const extStep = latestJob?.steps.find((s) => s.stepKey === "INFORMATION_EXTRACTION");
    const summarisation = safeJsonParse<DocumentSummarisationOutput | null>(
      sumStep?.outputJson,
      null
    );
    const extraction = safeJsonParse<InformationExtractionOutput | null>(extStep?.outputJson, null);

    let matchSnippet: string | null = null;
    if (query) {
      const segments = buildSearchSegments({
        title: doc.title,
        filename: doc.originalFilename,
        collectionName: doc.collection?.name,
        tags,
        summarisation,
        extraction,
      });
      matchSnippet = findMatchSnippet(segments, query);
      if (!matchSnippet) continue;
    }

    const verifiedCount = doc.citations.filter((c) => c.verificationStatus === "VERIFIED").length;
    const needsReviewCount = doc.citations.filter(
      (c) =>
        c.verificationStatus === "NEEDS_REVIEW" ||
        c.verificationStatus === "INCORRECT" ||
        c.verificationStatus === "FLAGGED"
    ).length;

    mapped.push({
      id: doc.id,
      title: doc.title,
      originalFilename: doc.originalFilename,
      type: doc.type,
      sizeBytes: doc.sizeBytes,
      pageCount: doc.pageCount,
      status: doc.status,
      requiresVisionOcr: doc.requiresVisionOcr,
      qualityRating: doc.qualityRating,
      collection: doc.collection,
      tags,
      shortSummary: summarisation?.shortSummary ?? null,
      keyPointsCount: summarisation?.keyPoints?.length ?? 0,
      deadlinesCount: extraction?.deadlines?.length ?? 0,
      verifiedCount,
      needsReviewCount,
      totalCitations: doc.citations.length,
      sourceUnitsCount: doc._count.sourceUnits,
      embeddedAssetsCount: doc._count.embeddedAssets,
      createdAt: doc.createdAt.toISOString(),
      matchSnippet,
    });
  }

  return {
    documents: mapped,
    allTags: Array.from(tagSet).sort((a, b) => a.localeCompare(b)),
    collections,
  };
}

export async function getDashboardSummary(
  db: PrismaClient = prisma,
  userId?: string
): Promise<DashboardSummaryDTO> {
  const docScope = userId ? { userId } : {};
  const relDocScope = userId ? { document: { userId } } : {};

  const [
    libResult,
    readyDocuments,
    processingDocuments,
    failedDocuments,
    textRoutedCount,
    visionRoutedCount,
    completedJobs,
    verifiedCitations,
    totalCitations,
    flaggedCitations,
    poorOrFailedDocs,
    automationExports,
  ] = await Promise.all([
    listLibraryDocuments({ sort: "newest" }, db, userId),
    db.document.count({ where: { ...docScope, status: "READY" } }),
    db.document.count({
      where: { ...docScope, status: { in: ["UPLOADED", "PARSING", "PARSED", "ANALYZING"] } },
    }),
    db.document.count({ where: { ...docScope, status: "FAILED" } }),
    db.processingJob.count({ where: { ...relDocScope, routePath: "text" } }),
    db.processingJob.count({ where: { ...relDocScope, routePath: "vision" } }),
    db.processingJob.findMany({
      where: {
        ...relDocScope,
        status: "DONE",
        startedAt: { not: null },
        completedAt: { not: null },
      },
      select: { startedAt: true, completedAt: true },
      take: 40,
      orderBy: { createdAt: "desc" },
    }),
    db.citation.count({ where: { ...relDocScope, verificationStatus: "VERIFIED" } }),
    db.citation.count({ where: relDocScope }),
    db.citation.findMany({
      where: {
        ...relDocScope,
        OR: [
          { verificationStatus: { in: ["INCORRECT", "NEEDS_REVIEW", "FLAGGED"] } },
          { confidence: "LOW", verificationStatus: "UNREVIEWED" },
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: 8,
      include: {
        document: { select: { id: true, title: true } },
      },
    }),
    db.document.findMany({
      where: {
        ...docScope,
        OR: [{ status: "FAILED" }, { qualityRating: { in: ["POOR", "PARTIALLY_READABLE"] } }],
      },
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: {
        id: true,
        title: true,
        status: true,
        qualityRating: true,
        errorMessage: true,
        updatedAt: true,
      },
    }),
    db.automationRun.count({ where: { ...docScope, status: "SUCCEEDED" } }),
  ]);

  const durations = completedJobs
    .map((j) =>
      j.startedAt && j.completedAt
        ? Math.max(0, j.completedAt.getTime() - j.startedAt.getTime())
        : null
    )
    .filter((v): v is number => v !== null);

  const avgProcessingMs =
    durations.length > 0
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null;

  const reviewItems: DashboardReviewItem[] = [];

  for (const c of flaggedCitations) {
    const isHigh = c.verificationStatus === "INCORRECT" || c.confidence === "LOW";
    reviewItems.push({
      id: `cit-${c.id}`,
      kind: "citation",
      documentId: c.document.id,
      documentTitle: c.document.title,
      severity: isHigh ? "HIGH" : "MEDIUM",
      badgeLabel:
        c.verificationStatus === "INCORRECT"
          ? "Marked Incorrect"
          : c.verificationStatus === "NEEDS_REVIEW" || c.verificationStatus === "FLAGGED"
            ? "Needs Review"
            : "Low Confidence",
      detail: c.quote.slice(0, 120) + (c.quote.length > 120 ? "…" : ""),
      location: c.pageNumber ? `Page ${c.pageNumber}` : (c.anchorId ?? "Source"),
      createdAt: c.updatedAt.toISOString(),
    });
  }

  for (const d of poorOrFailedDocs) {
    reviewItems.push({
      id: `doc-${d.id}`,
      kind: "document",
      documentId: d.id,
      documentTitle: d.title,
      severity: d.status === "FAILED" || d.qualityRating === "POOR" ? "HIGH" : "MEDIUM",
      badgeLabel:
        d.status === "FAILED"
          ? "Processing Failed"
          : d.qualityRating === "POOR"
            ? "Poor Quality"
            : "Partially Readable",
      detail:
        d.errorMessage ||
        (d.qualityRating === "POOR"
          ? "Low-resolution scan or blurred text — verify extracted facts or re-upload."
          : "Some pages/regions had scan softness or partial legibility."),
      location: "Document",
      createdAt: d.updatedAt.toISOString(),
    });
  }

  return {
    stats: {
      totalDocuments: libResult.documents.length,
      readyDocuments,
      processingDocuments,
      failedDocuments,
      totalCollections: libResult.collections.length,
      textRoutedCount,
      visionRoutedCount,
      avgProcessingMs,
      verifiedCitations,
      totalCitations,
      needsReviewCount: reviewItems.length,
      automationExports,
    },
    recentDocuments: libResult.documents.slice(0, 6),
    reviewItems: reviewItems.slice(0, 8),
    collections: libResult.collections,
  };
}
