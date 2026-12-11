import "server-only";
import type { ConfidenceLevel, PrismaClient, VerificationStatus } from "@prisma/client";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { ImageUnderstandingOutput } from "@/lib/prompts/image-understanding";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import {
  makeExtractedItemKey,
  makeKeyPointItemKey,
  scoreToConfidenceTier,
} from "@/lib/verification";

function scoreToConfidenceLevel(score: number): ConfidenceLevel {
  return scoreToConfidenceTier(score);
}

function parsePageNumber(location: string): number {
  const match = location.match(/\d+/);
  if (!match) return 1;
  const num = Number(match[0]);
  return Number.isFinite(num) && num >= 1 ? num : 1;
}

async function getOrCreateActiveAnalysisRun(
  db: PrismaClient,
  documentId: string,
  modelUsed: string
) {
  const existing = await db.analysisRun.findFirst({
    where: { documentId, isActive: true },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    return existing;
  }

  return db.analysisRun.create({
    data: {
      documentId,
      modelUsed,
      explanationLevel: "STANDARD",
      executiveSummary: "",
      isActive: true,
    },
  });
}

async function snapshotExistingVerifications(
  db: PrismaClient,
  documentId: string
): Promise<
  Map<string, { status: VerificationStatus; userNote: string | null; verifiedAt: Date | null }>
> {
  const existing = await db.citation.findMany({
    where: { documentId, itemKey: { not: null } },
    select: {
      itemKey: true,
      verificationStatus: true,
      userNote: true,
      verifiedAt: true,
    },
  });

  const map = new Map<
    string,
    { status: VerificationStatus; userNote: string | null; verifiedAt: Date | null }
  >();
  for (const row of existing) {
    if (row.itemKey) {
      map.set(row.itemKey, {
        status: row.verificationStatus,
        userNote: row.userNote,
        verifiedAt: row.verifiedAt,
      });
    }
  }
  return map;
}

export async function syncSummarisationResults(
  db: PrismaClient,
  documentId: string,
  modelUsed: string,
  output: DocumentSummarisationOutput
): Promise<void> {
  const run = await getOrCreateActiveAnalysisRun(db, documentId, modelUsed);
  const preserved = await snapshotExistingVerifications(db, documentId);

  await db.$transaction(async (tx) => {
    await tx.analysisRun.update({
      where: { id: run.id },
      data: {
        modelUsed,
        executiveSummary: `${output.shortSummary}\n\n${output.detailedSummary}`.trim(),
      },
    });

    // Replace previous summarisation items & key-point citations cleanly on retry
    await tx.citation.deleteMany({
      where: { documentId, itemKey: { startsWith: "key-point-" } },
    });
    await tx.extractedItem.deleteMany({
      where: {
        analysisRunId: run.id,
        category: { in: ["SUMMARY_CLAIM", "CONCEPT_EXPLANATION"] },
      },
    });

    await tx.extractedItem.create({
      data: {
        analysisRunId: run.id,
        category: "CONCEPT_EXPLANATION",
        title: "First-Year Student Explanation",
        content: output.firstYearExplanation.overview,
        simplifiedAnalogy: output.firstYearExplanation.analogy,
        importance: 3,
        orderIndex: 0,
        metadataJson: JSON.stringify({
          whyItMatters: output.firstYearExplanation.whyItMatters,
          prerequisiteTerms: output.firstYearExplanation.prerequisiteTerms,
        }),
      },
    });

    for (let idx = 0; idx < output.keyPoints.length; idx += 1) {
      const point = output.keyPoints[idx];
      const itemKey = makeKeyPointItemKey(idx);
      const prev = preserved.get(itemKey);

      await tx.extractedItem.create({
        data: {
          analysisRunId: run.id,
          category: "SUMMARY_CLAIM",
          title: point.title,
          content: point.detail,
          importance: 2,
          orderIndex: idx + 1,
          citations: {
            create: {
              documentId,
              itemKey,
              pageNumber: parsePageNumber(point.sourceReference.location),
              anchorId: point.sourceReference.region,
              quote: point.sourceReference.quote,
              confidence: scoreToConfidenceLevel(point.confidence),
              verificationStatus: prev?.status ?? "UNREVIEWED",
              userNote: prev?.userNote ?? null,
              verifiedAt: prev?.verifiedAt ?? null,
            },
          },
        },
      });
    }
  });
}

export async function syncImageUnderstandingResults(
  db: PrismaClient,
  documentId: string,
  modelUsed: string,
  output: ImageUnderstandingOutput
): Promise<void> {
  const run = await getOrCreateActiveAnalysisRun(db, documentId, modelUsed);

  const scanNotes =
    output.uncertainties.length > 0
      ? output.uncertainties.map((u) => `[${u.region}] ${u.issue}: ${u.reason}`).join("\n")
      : `Overall visual legibility: ${output.overallLegibility}`;

  await db.$transaction(async (tx) => {
    await tx.analysisRun.update({
      where: { id: run.id },
      data: { scanNotes },
    });

    await tx.extractedTable.deleteMany({
      where: { analysisRunId: run.id },
    });

    const tablesWithRows = output.visualInterpretations.filter(
      (item) => item.extractedRows.length >= 2
    );

    for (let idx = 0; idx < tablesWithRows.length; idx += 1) {
      const table = tablesWithRows[idx];
      const [headers, ...rows] = table.extractedRows;
      await tx.extractedTable.create({
        data: {
          analysisRunId: run.id,
          title: table.title,
          caption: table.interpretation,
          headersJson: JSON.stringify(headers ?? []),
          rowsJson: JSON.stringify(rows),
          orderIndex: idx,
          citations: {
            create: {
              documentId,
              pageNumber: parsePageNumber(table.sourceRegion),
              anchorId: table.sourceRegion,
              quote: table.interpretation.slice(0, 240),
              confidence: scoreToConfidenceLevel(table.confidence),
            },
          },
        },
      });
    }
  });
}

export async function syncInformationExtractionResults(
  db: PrismaClient,
  documentId: string,
  modelUsed: string,
  output: InformationExtractionOutput
): Promise<void> {
  const run = await getOrCreateActiveAnalysisRun(db, documentId, modelUsed);
  const preserved = await snapshotExistingVerifications(db, documentId);

  await db.$transaction(async (tx) => {
    await tx.citation.deleteMany({
      where: { documentId, itemKey: { startsWith: "extract-" } },
    });
    await tx.extractedItem.deleteMany({
      where: {
        analysisRunId: run.id,
        category: { in: ["DEFINITION", "FORMULA", "TIMELINE_EVENT", "KEY_POINT", "STATISTIC"] },
      },
    });

    let order = 0;

    const createItem = async (params: {
      itemKey: string;
      category: "DEFINITION" | "FORMULA" | "TIMELINE_EVENT" | "KEY_POINT" | "STATISTIC";
      title: string;
      content: string;
      importance?: number;
      location: string;
      region: string;
      quote: string;
      confidence: number;
    }) => {
      const prev = preserved.get(params.itemKey);
      await tx.extractedItem.create({
        data: {
          analysisRunId: run.id,
          category: params.category,
          title: params.title,
          content: params.content,
          importance: params.importance ?? 2,
          orderIndex: order++,
          citations: {
            create: {
              documentId,
              itemKey: params.itemKey,
              pageNumber: parsePageNumber(params.location),
              anchorId: params.region,
              quote: params.quote,
              confidence: scoreToConfidenceLevel(params.confidence),
              verificationStatus: prev?.status ?? "UNREVIEWED",
              userNote: prev?.userNote ?? null,
              verifiedAt: prev?.verifiedAt ?? null,
            },
          },
        },
      });
    };

    for (let i = 0; i < output.definitions.length; i += 1) {
      const def = output.definitions[i];
      await createItem({
        itemKey: makeExtractedItemKey("definitions", i),
        category: "DEFINITION",
        title: def.term,
        content: def.definition,
        location: def.sourceReference.location,
        region: def.sourceReference.region,
        quote: def.sourceReference.quote,
        confidence: def.confidence,
      });
    }

    for (let i = 0; i < output.formulas.length; i += 1) {
      const formula = output.formulas[i];
      await createItem({
        itemKey: makeExtractedItemKey("formulas", i),
        category: "FORMULA",
        title: formula.name,
        content: `${formula.expression} (${formula.variables})`,
        location: formula.sourceReference.location,
        region: formula.sourceReference.region,
        quote: formula.sourceReference.quote,
        confidence: formula.confidence,
      });
    }

    for (let i = 0; i < output.dates.length; i += 1) {
      const d = output.dates[i];
      await createItem({
        itemKey: makeExtractedItemKey("dates", i),
        category: "TIMELINE_EVENT",
        title: d.dateText,
        content: d.event,
        location: d.sourceReference.location,
        region: d.sourceReference.region,
        quote: d.sourceReference.quote,
        confidence: d.confidence,
      });
    }

    for (let i = 0; i < output.deadlines.length; i += 1) {
      const dl = output.deadlines[i];
      await createItem({
        itemKey: makeExtractedItemKey("deadlines", i),
        category: "KEY_POINT",
        title: `Deadline: ${dl.deliverable} (${dl.dueDate})`,
        content: dl.weightOrPenalty,
        importance: 3,
        location: dl.sourceReference.location,
        region: dl.sourceReference.region,
        quote: dl.sourceReference.quote,
        confidence: dl.confidence,
      });
    }

    for (let i = 0; i < output.gradingCriteria.length; i += 1) {
      const gc = output.gradingCriteria[i];
      await createItem({
        itemKey: makeExtractedItemKey("gradingCriteria", i),
        category: "STATISTIC",
        title: `${gc.component} (${gc.weight})`,
        content: gc.description,
        location: gc.sourceReference.location,
        region: gc.sourceReference.region,
        quote: gc.sourceReference.quote,
        confidence: gc.confidence,
      });
    }

    for (let i = 0; i < output.actionItems.length; i += 1) {
      const action = output.actionItems[i];
      await createItem({
        itemKey: makeExtractedItemKey("actionItems", i),
        category: "KEY_POINT",
        title: `Action: ${action.action}`,
        content: `${action.ownerOrAudience} — Due: ${action.dueReference}`,
        location: action.sourceReference.location,
        region: action.sourceReference.region,
        quote: action.sourceReference.quote,
        confidence: action.confidence,
      });
    }

    for (let i = 0; i < output.names.length; i += 1) {
      const n = output.names[i];
      await createItem({
        itemKey: makeExtractedItemKey("names", i),
        category: "KEY_POINT",
        title: n.name,
        content: n.roleOrContext,
        importance: 1,
        location: n.sourceReference.location,
        region: n.sourceReference.region,
        quote: n.sourceReference.quote,
        confidence: n.confidence,
      });
    }
  });
}
