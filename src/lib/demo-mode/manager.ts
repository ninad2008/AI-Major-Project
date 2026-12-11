import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { DocumentType, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { saveOriginalFile, deleteDocumentStorage } from "@/lib/storage";
import { createProcessingJob, executePipelineJob } from "@/lib/pipeline/runner";
import {
  buildOfflineMockPayloadForScenario,
  createScenarioMockAiService,
  ensureTestCasesSeeded,
  resolveSampleFilePath,
} from "@/lib/test-cases/runner";
import { evaluateTestCaseOutputs } from "@/lib/test-cases/evaluator";
import type { GroundTruthFact } from "@/lib/test-cases/types";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { ImageUnderstandingOutput } from "@/lib/prompts/image-understanding";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import { ensureBuiltInPromptsSeeded } from "@/lib/prompts/registry";
import { ensureBuiltInAssistantsSeeded } from "@/lib/prompt-lab/assistants";
import { computeCompletenessScore } from "@/lib/prompt-lab/analytics";
import { BUILT_IN_PROMPT_SLUGS, type BuiltInPromptSlug } from "@/lib/prompts";
import type { ReadingLevel, ReadingLevelExplanation } from "@/lib/prompts/reading-level";
import { getOutputsRoot } from "@/lib/automation/outputs-fs";
import { createLogger } from "@/lib/logger";
import {
  DEMO_MODE_TAG,
  type DemoDocumentSummary,
  type DemoWorkspaceStatus,
} from "@/lib/demo-mode/types";

const demoLogger = createLogger("demo-mode");

interface DemoSampleBlueprint {
  slug: string;
  title: string;
  courseName: string;
  courseDescription: string;
  courseColor: string;
  tags: string[];
  preloadedReadingLevels?: Partial<Record<ReadingLevel, ReadingLevelExplanation>>;
}

/**
 * Ordered so the primary showcase document ("clean-pdf-lecture-notes") is created LAST,
 * making it the top/default document on Dashboard, Library, and Prompt Lab automatically.
 */
const DEMO_SAMPLE_BLUEPRINTS: DemoSampleBlueprint[] = [
  {
    slug: "blurry-whiteboard-timetable",
    title: "Whiteboard Photo — Weekly Class Timetable",
    courseName: "General-Studies",
    courseDescription: "Captured study schedules, whiteboards, and quick classroom handouts.",
    courseColor: "#B45309",
    tags: [DEMO_MODE_TAG, "whiteboard", "vision-ocr", "quality-warning"],
  },
  {
    slug: "pptx-slides-with-diagrams",
    title: "DATA 220 — Model Evaluation & Overfitting Slides",
    courseName: "DATA 220 — Machine Learning",
    courseDescription: "Lecture slide decks, validation loss curves, and lab notebooks.",
    courseColor: "#0F766E",
    tags: [DEMO_MODE_TAG, "DATA 220", "slides", "charts"],
  },
  {
    slug: "docx-assignment-brief",
    title: "CS 310 — Assignment 2: Raft Consensus Brief",
    courseName: "CS 310 — Distributed Systems",
    courseDescription: "Assignment briefs, milestone rubrics, and systems design specs.",
    courseColor: "#3E7B6A",
    tags: [DEMO_MODE_TAG, "CS 310", "deadlines", "rubric"],
  },
  {
    slug: "scanned-pdf-syllabus",
    title: "ECON 101 — Printed Course Syllabus (Scanned)",
    courseName: "ECON 101 — Microeconomics",
    courseDescription: "Scanned syllabus, grading breakdown, and exam schedule.",
    courseColor: "#6D4C7D",
    tags: [DEMO_MODE_TAG, "ECON 101", "scanned-pdf", "syllabus"],
  },
  {
    slug: "clean-pdf-lecture-notes",
    title: "PHYS 204 — Thermodynamics & Carnot Heat Engines",
    courseName: "PHYS 204 — Thermodynamics",
    courseDescription:
      "Core laws of thermodynamics, Carnot efficiency derivations, and problem sets.",
    courseColor: "#2B5B6C",
    tags: [DEMO_MODE_TAG, "PHYS 204", "thermodynamics", "exam-prep"],
    preloadedReadingLevels: {
      simple: {
        level: "simple",
        overview:
          "Heat engines turn heat into useful motion—like a steam turbine or car engine—but nature sets a strict tax: you can never turn 100% of heat into work. Some heat always has to escape to a colder side. The bigger the temperature gap between the hot side and the cold side, the higher the maximum efficiency you can reach.",
        analogy:
          "Picture a waterwheel powered by a waterfall: water can only spin the wheel as it falls from a higher level (hot reservoir) to a lower level (cold sink). If both levels are the same height, the wheel stops.",
        whyItMatters:
          "Almost every thermodynamics midterm asks you to calculate Carnot efficiency and remember to convert temperatures into Kelvin first.",
        studyTips: [
          "Energy is conserved: internal energy change equals heat added minus work done (dU = Q - W).",
          "A heat engine must always dump some waste heat to a cold sink (Kelvin-Planck statement).",
          "Maximum possible efficiency is eta_max = 1 - (T_c / T_h) using temperatures in Kelvin.",
          "At T_h = 600 K and T_c = 300 K, the absolute ceiling is 50% efficiency.",
        ],
        prerequisiteTerms: [
          {
            term: "Heat Reservoir",
            plainDefinition:
              "A huge thermal source or sink whose temperature barely changes when heat enters or leaves.",
          },
          {
            term: "Kelvin (K)",
            plainDefinition:
              "An absolute temperature scale starting at absolute zero (0 K = -273.15 C); required for thermodynamic ratios.",
          },
        ],
      },
      standard: {
        level: "standard",
        overview:
          "Lecture 7 develops the thermodynamic limits of cyclic heat engines from the First and Second Laws. While the First Law (dU = Q - W) accounts for energy conservation, the Kelvin-Planck statement proves that cyclic conversion of heat into work requires heat rejection to a cold reservoir. Carnot's reversible cycle establishes the universal upper efficiency bound eta_max = 1 - (T_c / T_h).",
        analogy:
          "Like a hydroelectric turbine operating between an upper dam and a lower river—work is extracted strictly from the potential drop between reservoirs, never from stagnant water at one elevation.",
        whyItMatters:
          "Carnot efficiency sets the theoretical benchmark for real power plants, refrigerators, and Problem Set 4 (due October 21, 2026 at 17:00 on Gradescope).",
        studyTips: [
          "First Law energy balance: dU = Q - W relates internal energy change to heat absorbed and work performed.",
          "Second Law (Kelvin-Planck): no cyclic device can achieve 100% thermal-to-work efficiency.",
          "Carnot bound depends strictly on absolute reservoir temperatures: eta_max = 1 - (T_c / T_h).",
          "Worked example: T_h = 600 K, T_c = 300 K yields eta_max = 0.50 (50%).",
        ],
        prerequisiteTerms: [
          {
            term: "Cyclic Process",
            plainDefinition:
              "A closed thermodynamic loop where the working substance returns to its initial state (net dU = 0).",
          },
          {
            term: "Reversible Carnot Cycle",
            plainDefinition:
              "An idealized four-step cycle (two isothermal, two adiabatic stages) with zero entropy generation.",
          },
        ],
      },
      detailed: {
        level: "detailed",
        overview:
          "In PHYS 204 Lecture 7 (Dr. Elena Vance, October 14, 2026), energy conservation (dU = Q - W) is paired with the Second Law's Kelvin-Planck constraint to bound thermal engine performance. Because net internal energy vanishes over a closed cycle, net work equals Q_h - Q_c, yielding eta = 1 - Q_c/Q_h. For a reversible Carnot engine with zero net entropy generation (Q_h/T_h = Q_c/T_c), the heat ratio collapses to the absolute temperature ratio T_c/T_h, establishing eta_max = 1 - (T_c / T_h) as an upper bound independent of working fluid.",
        analogy:
          "Analogous to an ideal frictionless gravitational generator lowering mass from potential height T_h to T_c: any irreversibility (friction, turbulence, finite-gradient heat transfer) dissipates available work and pushes real efficiency strictly below 1 - T_c/T_h.",
        whyItMatters:
          "Exam derivations test both applying eta_max = 1 - (T_c / T_h) in Kelvin and explaining why real engines fall short of the Carnot limit due to irreversible entropy production. Remember Problem Set 4 is due October 21, 2026 at 17:00 via Gradescope.",
        studyTips: [
          "First Law differential form: dU = Q - W; over one full cycle, dU_cycle = 0 so W_net = Q_h - Q_c.",
          "Kelvin-Planck statement forbids Q_c = 0 in any cyclic heat engine operating on a single thermal reservoir.",
          "Reversibility condition dS_univ = 0 implies Q_c / Q_h = T_c / T_h, producing eta_max = 1 - (T_c / T_h).",
          "For T_h = 600 K and T_c = 300 K, eta_max = 1 - (300/600) = 0.50 (50%); any claim exceeding 50% violates the Second Law.",
        ],
        prerequisiteTerms: [
          {
            term: "Thermal Efficiency (eta)",
            plainDefinition:
              "Dimensionless ratio of net mechanical work output W_net to heat absorbed from the hot reservoir Q_h.",
          },
          {
            term: "Entropy Generation (dS_univ)",
            plainDefinition:
              "Irreversible entropy increase in real processes; equals zero only in an idealized reversible Carnot cycle.",
          },
        ],
      },
    },
  },
];

function inferDocumentType(filename: string): DocumentType {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".pdf") return "PDF";
  if (ext === ".docx") return "DOCX";
  if (ext === ".pptx") return "PPTX";
  return "IMAGE";
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function hasDemoTag(tagsJson: string | null | undefined): boolean {
  const tags = safeJsonParse<string[]>(tagsJson, []);
  return tags.includes(DEMO_MODE_TAG);
}

const FILENAME_TO_DEMO_SLUG: Record<string, string> = {
  "01-clean-lecture-notes.pdf": "clean-pdf-lecture-notes",
  "02-scanned-syllabus.pdf": "scanned-pdf-syllabus",
  "03-assignment-brief.docx": "docx-assignment-brief",
  "04-slides-with-diagrams.pptx": "pptx-slides-with-diagrams",
  "05-blurry-whiteboard-timetable.png": "blurry-whiteboard-timetable",
};

function extractDemoSlug(
  metadataJson: string | null | undefined,
  originalFilename?: string
): string | null {
  const meta = safeJsonParse<Record<string, unknown>>(metadataJson, {});
  if (typeof meta.demoSlug === "string") return meta.demoSlug;
  if (originalFilename && FILENAME_TO_DEMO_SLUG[originalFilename]) {
    return FILENAME_TO_DEMO_SLUG[originalFilename];
  }
  return null;
}

export async function getDemoWorkspaceStatus(
  userId: string,
  db: PrismaClient = prisma
): Promise<DemoWorkspaceStatus> {
  const userDocs = await db.document.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      originalFilename: true,
      type: true,
      qualityRating: true,
      status: true,
      tagsJson: true,
      metadataJson: true,
      collection: { select: { name: true } },
      processingJobs: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { routePath: true },
      },
    },
  });

  const demoDocs = userDocs.filter((doc) => hasDemoTag(doc.tagsJson));
  const demoDocIds = demoDocs.map((d) => d.id);

  const [promptLabRuns, testCaseRuns, automationRuns, citationGroups] =
    demoDocIds.length > 0
      ? await Promise.all([
          db.promptLabRun.count({ where: { documentId: { in: demoDocIds } } }),
          db.testCaseRun.count({ where: { documentId: { in: demoDocIds } } }),
          db.automationRun.count({ where: { documentId: { in: demoDocIds } } }),
          db.citation.groupBy({
            by: ["verificationStatus"],
            where: { documentId: { in: demoDocIds }, itemKey: { not: null } },
            _count: { _all: true },
          }),
        ])
      : [0, 0, 0, []];

  let totalCitations = 0;
  let verifiedCitations = 0;
  for (const row of citationGroups) {
    totalCitations += row._count._all;
    if (row.verificationStatus === "VERIFIED") {
      verifiedCitations += row._count._all;
    }
  }

  const summaries: DemoDocumentSummary[] = demoDocs.map((doc) => ({
    id: doc.id,
    slug: extractDemoSlug(doc.metadataJson, doc.originalFilename) ?? doc.originalFilename,
    title: doc.title,
    filename: doc.originalFilename,
    type: doc.type,
    qualityRating: doc.qualityRating,
    status: doc.status,
    routePath: doc.processingJobs[0]?.routePath ?? null,
    courseName: doc.collection?.name ?? null,
  }));

  const findBySlug = (slug: string) => summaries.find((d) => d.slug === slug)?.id ?? null;

  return {
    active: summaries.length >= DEMO_SAMPLE_BLUEPRINTS.length,
    loadedCount: summaries.length,
    totalSamples: DEMO_SAMPLE_BLUEPRINTS.length,
    primaryDocumentId: findBySlug("clean-pdf-lecture-notes") ?? summaries[0]?.id ?? null,
    scannedDocumentId: findBySlug("scanned-pdf-syllabus"),
    blurryDocumentId: findBySlug("blurry-whiteboard-timetable"),
    slidesDocumentId: findBySlug("pptx-slides-with-diagrams"),
    docxDocumentId: findBySlug("docx-assignment-brief"),
    documents: summaries,
    stats: {
      promptLabRuns,
      testCaseRuns,
      automationRuns,
      verifiedCitations,
      totalCitations,
    },
  };
}

export async function clearDemoWorkspace(
  userId: string,
  db: PrismaClient = prisma
): Promise<{
  deletedDocuments: number;
  deletedAutomationRuns: number;
  deletedTestRuns: number;
}> {
  const userDocs = await db.document.findMany({
    where: { userId },
    select: {
      id: true,
      tagsJson: true,
      collectionId: true,
    },
  });

  const demoDocs = userDocs.filter((doc) => hasDemoTag(doc.tagsJson));
  const demoDocIds = demoDocs.map((d) => d.id);
  const touchedCollectionIds = Array.from(
    new Set(demoDocs.map((d) => d.collectionId).filter((id): id is string => Boolean(id)))
  );

  if (demoDocIds.length === 0) {
    return { deletedDocuments: 0, deletedAutomationRuns: 0, deletedTestRuns: 0 };
  }

  // Clean up automation output directories written for demo documents
  const demoAutoRuns = await db.automationRun.findMany({
    where: { documentId: { in: demoDocIds } },
    select: { id: true, outputDir: true },
  });

  const outputsRoot = getOutputsRoot();
  for (const run of demoAutoRuns) {
    if (!run.outputDir) continue;
    try {
      const candidate = path.resolve(/*turbopackIgnore: true*/ outputsRoot, run.outputDir);
      if (candidate.startsWith(outputsRoot + path.sep)) {
        await fs.rm(candidate, { recursive: true, force: true });
      }
    } catch {
      // Best-effort cleanup of demo output folder
    }
  }

  // Delete explicit child rows whose FK is SetNull (TestCaseRun & AutomationRun)
  const deletedTestRuns = await db.testCaseRun.deleteMany({
    where: { documentId: { in: demoDocIds } },
  });
  const deletedAutoRuns = await db.automationRun.deleteMany({
    where: { documentId: { in: demoDocIds } },
  });

  // Delete uploaded files on disk
  for (const docId of demoDocIds) {
    try {
      await deleteDocumentStorage(docId);
    } catch {
      // Best-effort cleanup
    }
  }

  // Delete demo documents (cascades SourceUnits, Jobs, Steps, Citations, AnalysisRuns, PromptLabRuns)
  const deletedDocs = await db.document.deleteMany({
    where: { id: { in: demoDocIds }, userId },
  });

  // Remove demo collections if they are now empty
  for (const colId of touchedCollectionIds) {
    const remaining = await db.document.count({ where: { collectionId: colId } });
    if (remaining === 0) {
      await db.collection.deleteMany({ where: { id: colId, userId } });
    }
  }

  demoLogger.info("demo_workspace_cleared", {
    userId,
    deletedDocuments: deletedDocs.count,
    deletedAutomationRuns: deletedAutoRuns.count,
    deletedTestRuns: deletedTestRuns.count,
  });

  return {
    deletedDocuments: deletedDocs.count,
    deletedAutomationRuns: deletedAutoRuns.count,
    deletedTestRuns: deletedTestRuns.count,
  };
}

async function seedPreloadedPromptLabRuns(
  userId: string,
  documentId: string,
  slug: string,
  db: PrismaClient
): Promise<void> {
  const templates = await db.promptTemplate.findMany({
    where: {
      slug: {
        in: [
          BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
          BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
          BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
        ],
      },
    },
    include: { versions: { orderBy: { version: "desc" } } },
  });

  const promptSpecs: Array<{
    slug: BuiltInPromptSlug;
    operation: string;
    latencyMs: number;
    rating: number;
  }> = [
    {
      slug: BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
      operation: "pipeline:summarisation",
      latencyMs: 640,
      rating: 5,
    },
    {
      slug: BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
      operation: "pipeline:image_understanding",
      latencyMs: 820,
      rating: 4,
    },
    {
      slug: BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
      operation: "pipeline:information_extraction",
      latencyMs: 590,
      rating: 5,
    },
  ];

  for (const spec of promptSpecs) {
    const tpl = templates.find((t) => t.slug === spec.slug);
    const activeVer =
      tpl?.versions.find((v) => v.version === tpl.activeVersion) ?? tpl?.versions[0];
    const output = buildOfflineMockPayloadForScenario(slug, spec.operation);
    if (!output) continue;

    const outputJson = JSON.stringify(output);
    const promptTokens = 540;
    const outputTokens = Math.max(180, Math.ceil(outputJson.length / 4));
    const completeness = computeCompletenessScore(spec.slug, output);

    await db.promptLabRun.create({
      data: {
        userId,
        documentId,
        promptSlug: spec.slug,
        promptVersion: activeVer?.version ?? 1,
        promptVersionTag: activeVer?.versionTag ?? "1.0.0",
        modelId: "gemini-2.5-flash",
        providerName: "Gemini",
        routePath: "text",
        mode: "demo",
        outputJson,
        latencyMs: spec.latencyMs,
        promptTokens,
        outputTokens,
        totalTokens: promptTokens + outputTokens,
        completenessScore: completeness.score,
        userRating: spec.rating,
      },
    });
  }
}

async function seedPreloadedReadingLevels(
  documentId: string,
  readingLevels: Partial<Record<ReadingLevel, ReadingLevelExplanation>>,
  db: PrismaClient
): Promise<void> {
  const run = await db.analysisRun.findFirst({
    where: { documentId, isActive: true },
    orderBy: { createdAt: "desc" },
    include: {
      items: {
        where: { category: "CONCEPT_EXPLANATION" },
        orderBy: { orderIndex: "asc" },
        take: 1,
      },
    },
  });

  if (!run) return;
  const existingItem = run.items[0];
  if (existingItem) {
    const existingMeta = safeJsonParse<Record<string, unknown>>(existingItem.metadataJson, {});
    await db.extractedItem.update({
      where: { id: existingItem.id },
      data: {
        metadataJson: JSON.stringify({
          ...existingMeta,
          readingLevels,
        }),
      },
    });
  } else {
    await db.extractedItem.create({
      data: {
        analysisRunId: run.id,
        category: "CONCEPT_EXPLANATION",
        title: "Simplified Explanation",
        content: readingLevels.standard?.overview ?? "Preloaded explanation.",
        simplifiedAnalogy: readingLevels.standard?.analogy ?? null,
        metadataJson: JSON.stringify({ readingLevels }),
      },
    });
  }
}

async function seedSampleVerificationProgress(documentId: string, db: PrismaClient): Promise<void> {
  const citations = await db.citation.findMany({
    where: { documentId, itemKey: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  // Mark the first 2 citations VERIFIED and 1 NEEDS_REVIEW so Verification Summary looks alive
  // while leaving plenty of unreviewed items for the presenter to verify live.
  const now = new Date();
  if (citations[0]) {
    await db.citation.update({
      where: { id: citations[0].id },
      data: { verificationStatus: "VERIFIED", verifiedAt: now },
    });
  }
  if (citations[1]) {
    await db.citation.update({
      where: { id: citations[1].id },
      data: { verificationStatus: "VERIFIED", verifiedAt: now },
    });
  }
  if (citations[2]) {
    await db.citation.update({
      where: { id: citations[2].id },
      data: { verificationStatus: "NEEDS_REVIEW", verifiedAt: now },
    });
  }
}

/**
 * Preloads all 5 bundled sample documents with full parsed units, deterministic
 * AI results, clickable citations, preloaded Simple/Standard/Detailed explanations,
 * Prompt Lab runs, Test Case evaluations, Automation exports, and Workflow telemetry.
 * Runs completely offline with zero external Gemini API calls.
 */
export async function preloadDemoWorkspace(
  userId: string,
  options: { forceReset?: boolean; db?: PrismaClient } = {}
): Promise<DemoWorkspaceStatus> {
  const db = options.db ?? prisma;
  const startedAt = Date.now();

  await Promise.all([
    ensureBuiltInPromptsSeeded(db),
    ensureBuiltInAssistantsSeeded(db),
    ensureTestCasesSeeded(db),
  ]);

  if (options.forceReset) {
    await clearDemoWorkspace(userId, db);
  } else {
    const existing = await getDemoWorkspaceStatus(userId, db);
    if (existing.active) {
      return existing;
    }
    if (existing.loadedCount > 0) {
      // Partial demo state — reset cleanly so all 5 samples are consistent
      await clearDemoWorkspace(userId, db);
    }
  }

  const testCases = await db.testCase.findMany({ orderBy: { orderIndex: "asc" } });
  const testCaseBySlug = new Map(testCases.map((tc) => [tc.slug, tc]));
  const collectionCache = new Map<string, string>();

  const getOrCreateCollection = async (bp: DemoSampleBlueprint): Promise<string> => {
    const cached = collectionCache.get(bp.courseName);
    if (cached) return cached;

    const existing = await db.collection.findFirst({
      where: { userId, name: bp.courseName },
      select: { id: true },
    });
    if (existing) {
      collectionCache.set(bp.courseName, existing.id);
      return existing.id;
    }

    const created = await db.collection.create({
      data: {
        userId,
        name: bp.courseName,
        description: bp.courseDescription,
        color: bp.courseColor,
      },
      select: { id: true },
    });
    collectionCache.set(bp.courseName, created.id);
    return created.id;
  };

  for (const bp of DEMO_SAMPLE_BLUEPRINTS) {
    const tc = testCaseBySlug.get(bp.slug);
    if (!tc) continue;

    const sampleFullPath = resolveSampleFilePath(tc.samplePath);
    const buffer = await fs.readFile(sampleFullPath);
    const ext = path.extname(tc.sampleFilename);
    const collectionId = await getOrCreateCollection(bp);

    const doc = await db.document.create({
      data: {
        userId,
        collectionId,
        title: bp.title,
        originalFilename: tc.sampleFilename,
        mimeType: tc.mimeType,
        type: inferDocumentType(tc.sampleFilename),
        sizeBytes: buffer.length,
        storagePath: "pending",
        tagsJson: JSON.stringify(bp.tags),
        metadataJson: JSON.stringify({
          demoMode: true,
          demoSlug: bp.slug,
        }),
        status: "UPLOADED",
      },
    });

    const storagePath = await saveOriginalFile(doc.id, ext, buffer);
    await db.document.update({
      where: { id: doc.id },
      data: { storagePath },
    });

    const stepStart = Date.now();
    const job = await createProcessingJob(doc.id, db);
    const completedJob = await executePipelineJob(job.id, {
      db,
      aiService: createScenarioMockAiService(bp.slug),
      skipAutomation: false,
    });

    // Hydrate ground-truth TestCaseRun so /test-cases is immediately populated
    const refreshedDoc = await db.document.findUnique({
      where: { id: doc.id },
      include: { sourceUnits: { orderBy: { unitIndex: "asc" } } },
    });
    const parsedSourceText = (refreshedDoc?.sourceUnits ?? [])
      .map((u) => u.textContent)
      .join("\n\n");

    const getStepOutput = <T>(stepKey: string): T | null => {
      const step = completedJob.steps.find((s) => s.stepKey === stepKey);
      return (step?.output as T | null) ?? null;
    };

    const groundTruthFacts = safeJsonParse<GroundTruthFact[]>(tc.groundTruthFactsJson, []);
    const evaluation = evaluateTestCaseOutputs({
      groundTruthFacts,
      outputs: {
        summarisation: getStepOutput<DocumentSummarisationOutput>("SUMMARISATION"),
        imageUnderstanding: getStepOutput<ImageUnderstandingOutput>("IMAGE_UNDERSTANDING"),
        informationExtraction: getStepOutput<InformationExtractionOutput>("INFORMATION_EXTRACTION"),
      },
      parsedSourceText,
      pageCount: refreshedDoc?.pageCount ?? 1,
    });

    const totalTokens = completedJob.steps.reduce((acc, s) => acc + (s.totalTokens ?? 0), 0);

    await db.testCaseRun.create({
      data: {
        testCaseId: tc.id,
        documentId: doc.id,
        status: completedJob.status === "FAILED" ? "ERROR" : evaluation.status,
        mode: "mock",
        actualRoute: completedJob.routePath ?? tc.expectedRoute,
        actualQuality: refreshedDoc?.qualityRating ?? null,
        accuracyScore: evaluation.accuracyScore,
        passedFacts: evaluation.passedFacts,
        totalFacts: evaluation.totalFacts,
        hallucinationCount: evaluation.hallucinationCount,
        latencyMs: Math.max(120, Date.now() - stepStart),
        totalTokens,
        factResultsJson: JSON.stringify(evaluation.factResults),
        hallucinationsJson: JSON.stringify(evaluation.hallucinations),
        diagnosticsJson: refreshedDoc?.diagnosticsJson ?? null,
        errorMessage: completedJob.errorMessage ?? null,
      },
    });

    if (bp.preloadedReadingLevels) {
      await seedPreloadedReadingLevels(doc.id, bp.preloadedReadingLevels, db);
    }

    if (bp.slug === "clean-pdf-lecture-notes") {
      await Promise.all([
        seedPreloadedPromptLabRuns(userId, doc.id, bp.slug, db),
        seedSampleVerificationProgress(doc.id, db),
      ]);
    }
  }

  const finalStatus = await getDemoWorkspaceStatus(userId, db);
  demoLogger.info("demo_workspace_preloaded", {
    userId,
    loadedCount: finalStatus.loadedCount,
    durationMs: Date.now() - startedAt,
    forceReset: Boolean(options.forceReset),
  });

  return finalStatus;
}
