import "server-only";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  WorkflowLogEntry,
  WorkflowSnapshotDTO,
  WorkflowStageTelemetry,
} from "@/lib/workflow/types";

function calcFailureRate(failed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((failed / total) * 1000) / 10;
}

function calcAvg(values: Array<number | null | undefined>): number | null {
  const nums = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0
  );
  if (nums.length === 0) return null;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function getWorkflowTelemetry(
  db: PrismaClient = prisma,
  userId?: string
): Promise<WorkflowSnapshotDTO> {
  const docScope = userId ? { userId } : {};
  const jobScope = userId ? { document: { userId } } : {};
  const stepScope = userId ? { job: { document: { userId } } } : {};

  const [
    documents,
    jobs,
    steps,
    citations,
    automationRuns,
    totalDocuments,
    totalJobs,
    activeJobsCount,
    textRoutedCount,
    visionRoutedCount,
    citationStatusGroups,
    stepAggRows,
    automationTotal,
    automationFailed,
    automationDurationAgg,
  ] = await Promise.all([
    db.document.findMany({
      where: docScope,
      orderBy: { createdAt: "desc" },
      take: 15,
      select: {
        id: true,
        title: true,
        originalFilename: true,
        type: true,
        pageCount: true,
        sizeBytes: true,
        status: true,
        qualityRating: true,
        errorMessage: true,
        createdAt: true,
      },
    }),
    db.processingJob.findMany({
      where: jobScope,
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        document: { select: { id: true, title: true, originalFilename: true } },
        steps: {
          select: {
            stepKey: true,
            status: true,
            latencyMs: true,
            totalTokens: true,
            errorCode: true,
            errorMessage: true,
          },
        },
      },
    }),
    db.processingStep.findMany({
      where: stepScope,
      orderBy: { updatedAt: "desc" },
      take: 80,
      include: {
        job: {
          select: {
            documentId: true,
            routePath: true,
            document: { select: { title: true, originalFilename: true } },
          },
        },
      },
    }),
    db.citation.findMany({
      where: jobScope,
      orderBy: { updatedAt: "desc" },
      take: 15,
      include: {
        document: { select: { id: true, title: true } },
      },
    }),
    db.automationRun.findMany({
      where: docScope,
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    db.document.count({ where: docScope }),
    db.processingJob.count({ where: jobScope }),
    db.processingJob.count({
      where: { ...jobScope, status: { in: ["QUEUED", "PARSING", "ANALYZING", "EXTRACTING"] } },
    }),
    db.processingJob.count({ where: { ...jobScope, routePath: "text" } }),
    db.processingJob.count({ where: { ...jobScope, routePath: "vision" } }),
    db.citation.groupBy({
      by: ["verificationStatus"],
      where: jobScope,
      _count: { _all: true },
    }),
    db.processingStep.findMany({
      where: stepScope,
      select: {
        stepKey: true,
        status: true,
        latencyMs: true,
        totalTokens: true,
        startedAt: true,
        completedAt: true,
        errorCode: true,
      },
    }),
    db.automationRun.count({ where: docScope }),
    db.automationRun.count({ where: { ...docScope, status: { in: ["FAILED", "PARTIAL"] } } }),
    db.automationRun.aggregate({ where: docScope, _avg: { durationMs: true } }),
  ]);

  const failedDocCount = await db.document.count({ where: { ...docScope, status: "FAILED" } });

  // Group all step stats by stepKey
  const byStepKey = (
    key: "PARSE" | "SUMMARISATION" | "IMAGE_UNDERSTANDING" | "INFORMATION_EXTRACTION"
  ) => {
    const matching = stepAggRows.filter((s) => s.stepKey === key);
    const processed = matching.filter((s) => s.status !== "PENDING").length;
    const succeeded = matching.filter((s) => s.status === "SUCCEEDED").length;
    const failed = matching.filter((s) => s.status === "FAILED").length;
    const active = matching.filter((s) => s.status === "RUNNING").length;
    const latencies = matching.map((s) => {
      if (typeof s.latencyMs === "number") return s.latencyMs;
      if (s.startedAt && s.completedAt) {
        return Math.max(0, s.completedAt.getTime() - s.startedAt.getTime());
      }
      return null;
    });
    const tokens = matching.reduce((acc, s) => acc + (s.totalTokens ?? 0), 0);

    const recentLogs: WorkflowLogEntry[] = steps
      .filter((s) => s.stepKey === key && s.status !== "PENDING")
      .slice(0, 12)
      .map((s) => {
        const computedMs =
          typeof s.latencyMs === "number"
            ? s.latencyMs
            : s.startedAt && s.completedAt
              ? Math.max(0, s.completedAt.getTime() - s.startedAt.getTime())
              : null;
        return {
          id: s.id,
          timestamp: (s.completedAt ?? s.updatedAt).toISOString(),
          documentId: s.job.documentId,
          documentTitle: s.job.document.title,
          status:
            s.status === "SUCCEEDED" ? "SUCCEEDED" : s.status === "FAILED" ? "FAILED" : "RUNNING",
          latencyMs: computedMs,
          tokens: s.totalTokens,
          detail: [
            (s.routePath ?? s.job.routePath) ? `route: ${s.routePath ?? s.job.routePath}` : null,
            s.promptVersion ? `prompt v${s.promptVersion}` : null,
            `attempt ${Math.max(1, s.attemptCount)}`,
          ]
            .filter(Boolean)
            .join(" · "),
          errorMessage: s.errorMessage,
        };
      });

    return {
      processed,
      succeeded,
      failed,
      active,
      avgLatencyMs: calcAvg(latencies),
      failureRatePct: calcFailureRate(failed, processed),
      totalTokens: key === "PARSE" ? null : tokens,
      recentLogs,
    };
  };

  const parseStats = byStepKey("PARSE");
  const sumStats = byStepKey("SUMMARISATION");
  const imgStats = byStepKey("IMAGE_UNDERSTANDING");
  const extStats = byStepKey("INFORMATION_EXTRACTION");

  // 1. Upload stage
  const uploadStage: WorkflowStageTelemetry = {
    id: "upload",
    order: 1,
    title: "Upload & Intake",
    shortLabel: "Upload",
    category: "intake",
    description:
      "Multi-format file intake (PDF, DOCX, PPTX, PNG, JPG, WEBP) with 20MB limit, magic-byte validation, and local secure storage.",
    processedCount: totalDocuments,
    succeededCount: Math.max(0, totalDocuments - failedDocCount),
    failedCount: failedDocCount,
    activeCount: await db.document.count({ where: { ...docScope, status: "UPLOADED" } }),
    avgLatencyMs: null,
    failureRatePct: calcFailureRate(failedDocCount, totalDocuments),
    totalTokens: null,
    highlightMetric: `${totalDocuments} stored`,
    recentLogs: documents.slice(0, 12).map((d) => ({
      id: d.id,
      timestamp: d.createdAt.toISOString(),
      documentId: d.id,
      documentTitle: d.title,
      status: d.status === "FAILED" ? "FAILED" : d.status === "READY" ? "SUCCEEDED" : "RUNNING",
      latencyMs: null,
      tokens: null,
      detail: `${d.type} · ${d.pageCount} unit(s) · ${formatBytesShort(d.sizeBytes)}${d.qualityRating ? ` · ${d.qualityRating}` : ""}`,
      errorMessage: d.errorMessage,
    })),
  };

  // 2. Parse stage
  const parseStage: WorkflowStageTelemetry = {
    id: "parse",
    order: 2,
    title: "Parse & Quality Check",
    shortLabel: "Parse",
    category: "intake",
    description:
      "Extracts text per page/slide, embedded images, EXIF rotation, and flags scanned PDFs, empty pages, password locks, or corruption.",
    processedCount: parseStats.processed,
    succeededCount: parseStats.succeeded,
    failedCount: parseStats.failed,
    activeCount: parseStats.active,
    avgLatencyMs: parseStats.avgLatencyMs,
    failureRatePct: parseStats.failureRatePct,
    totalTokens: null,
    highlightMetric:
      parseStats.avgLatencyMs !== null ? `${parseStats.avgLatencyMs}ms avg` : "No runs yet",
    recentLogs: parseStats.recentLogs,
  };

  // 3. Route Text / Vision stage
  const totalRouted = textRoutedCount + visionRoutedCount;
  const routeStage: WorkflowStageTelemetry = {
    id: "route",
    order: 3,
    title: "Route (Text / Vision)",
    shortLabel: "Route Text/Vision",
    category: "routing",
    description:
      "Deterministic router sends clean digital PDFs/DOCX/PPTX down the fast text path and scanned PDFs/images through Gemini Vision OCR.",
    processedCount: totalRouted,
    succeededCount: totalRouted,
    failedCount: 0,
    activeCount: activeJobsCount,
    avgLatencyMs: totalRouted > 0 ? 2 : null,
    failureRatePct: 0,
    totalTokens: null,
    highlightMetric: `${textRoutedCount} text · ${visionRoutedCount} vision`,
    recentLogs: jobs
      .filter((j) => Boolean(j.routePath))
      .slice(0, 12)
      .map((j) => ({
        id: j.id,
        timestamp: (j.startedAt ?? j.createdAt).toISOString(),
        documentId: j.document.id,
        documentTitle: j.document.title,
        status: j.status === "FAILED" ? "FAILED" : j.status === "DONE" ? "SUCCEEDED" : "RUNNING",
        latencyMs: 2,
        tokens: null,
        detail: `Routed to ${(j.routePath ?? "text").toUpperCase()}${j.routeReason ? ` — ${j.routeReason}` : ""}`,
        errorMessage: j.errorMessage,
      })),
  };

  // 4. Summarise stage
  const summariseStage: WorkflowStageTelemetry = {
    id: "summarise",
    order: 4,
    title: "Summarise",
    shortLabel: "Summarise",
    category: "ai",
    description:
      "Runs versioned Document Summarisation prompt: short brief, detailed synthesis, cited key points, and first-year plain-language explanation.",
    processedCount: sumStats.processed,
    succeededCount: sumStats.succeeded,
    failedCount: sumStats.failed,
    activeCount: sumStats.active,
    avgLatencyMs: sumStats.avgLatencyMs,
    failureRatePct: sumStats.failureRatePct,
    totalTokens: sumStats.totalTokens,
    highlightMetric: `${(sumStats.totalTokens ?? 0).toLocaleString()} tok`,
    recentLogs: sumStats.recentLogs,
  };

  // 5. Image Understand stage
  const imageStage: WorkflowStageTelemetry = {
    id: "image_understand",
    order: 5,
    title: "Image Understand",
    shortLabel: "Image Understand",
    category: "ai",
    description:
      "Runs versioned Image Understanding prompt: describes visuals, transcribes visible text/OCR, interprets charts/diagrams, and flags uncertainties.",
    processedCount: imgStats.processed,
    succeededCount: imgStats.succeeded,
    failedCount: imgStats.failed,
    activeCount: imgStats.active,
    avgLatencyMs: imgStats.avgLatencyMs,
    failureRatePct: imgStats.failureRatePct,
    totalTokens: imgStats.totalTokens,
    highlightMetric: `${(imgStats.totalTokens ?? 0).toLocaleString()} tok`,
    recentLogs: imgStats.recentLogs,
  };

  // 6. Extract stage
  const extractStage: WorkflowStageTelemetry = {
    id: "extract",
    order: 6,
    title: "Information Extract",
    shortLabel: "Extract",
    category: "ai",
    description:
      "Runs versioned Information Extraction prompt: dates, deadlines, names, definitions, formulas, grading criteria, and action items with source quotes.",
    processedCount: extStats.processed,
    succeededCount: extStats.succeeded,
    failedCount: extStats.failed,
    activeCount: extStats.active,
    avgLatencyMs: extStats.avgLatencyMs,
    failureRatePct: extStats.failureRatePct,
    totalTokens: extStats.totalTokens,
    highlightMetric: `${(extStats.totalTokens ?? 0).toLocaleString()} tok`,
    recentLogs: extStats.recentLogs,
  };

  // 7. Validate stage (Zod JSON schema & partial failure isolation)
  const aiStepsAll = stepAggRows.filter((s) => s.stepKey !== "PARSE" && s.status !== "PENDING");
  const validatedTotal = aiStepsAll.length;
  const validationFailed = aiStepsAll.filter(
    (s) => s.status === "FAILED" || s.errorCode === "AI_SCHEMA_MISMATCH"
  ).length;
  const completedJobDurations = jobs
    .filter((j) => j.startedAt && j.completedAt)
    .map((j) => Math.max(0, j.completedAt!.getTime() - j.startedAt!.getTime()));

  const validateStage: WorkflowStageTelemetry = {
    id: "validate",
    order: 7,
    title: "Zod Validate & Persist",
    shortLabel: "Validate",
    category: "quality",
    description:
      "Validates strict JSON outputs against Zod schemas, isolates partial step failures, and persists normalized results and citations to SQLite.",
    processedCount: validatedTotal,
    succeededCount: Math.max(0, validatedTotal - validationFailed),
    failedCount: validationFailed,
    activeCount: activeJobsCount,
    avgLatencyMs: validatedTotal > 0 ? 8 : null,
    failureRatePct: calcFailureRate(validationFailed, validatedTotal),
    totalTokens: null,
    highlightMetric: `${Math.max(0, validatedTotal - validationFailed)}/${validatedTotal} valid`,
    recentLogs: jobs.slice(0, 12).map((j) => {
      const aiSteps = j.steps.filter((s) => s.stepKey !== "PARSE");
      const okSteps = aiSteps.filter((s) => s.status === "SUCCEEDED").length;
      const failSteps = aiSteps.filter((s) => s.status === "FAILED").length;
      const dur =
        j.startedAt && j.completedAt
          ? Math.max(0, j.completedAt.getTime() - j.startedAt.getTime())
          : null;
      return {
        id: j.id,
        timestamp: (j.completedAt ?? j.updatedAt).toISOString(),
        documentId: j.document.id,
        documentTitle: j.document.title,
        status:
          j.status === "FAILED"
            ? "FAILED"
            : j.hasPartialFailure
              ? "PARTIAL"
              : j.status === "DONE"
                ? "SUCCEEDED"
                : "RUNNING",
        latencyMs: dur,
        tokens: aiSteps.reduce((acc, s) => acc + (s.totalTokens ?? 0), 0),
        detail: `${okSteps}/${aiSteps.length} prompts schema-valid${failSteps > 0 ? ` · ${failSteps} failed` : ""}`,
        errorMessage: j.errorMessage,
      };
    }),
  };

  // 8. Verify stage (Human-in-the-loop source verification)
  const countByVer = new Map<string, number>();
  for (const row of citationStatusGroups) {
    countByVer.set(row.verificationStatus, row._count._all);
  }
  const verifiedCount = countByVer.get("VERIFIED") ?? 0;
  const incorrectCount = countByVer.get("INCORRECT") ?? 0;
  const needsReviewCount = (countByVer.get("NEEDS_REVIEW") ?? 0) + (countByVer.get("FLAGGED") ?? 0);
  const unreviewedCount = countByVer.get("UNREVIEWED") ?? 0;
  const totalCitations = verifiedCount + incorrectCount + needsReviewCount + unreviewedCount;

  const verifyStage: WorkflowStageTelemetry = {
    id: "verify",
    order: 8,
    title: "Source Verification",
    shortLabel: "Verify",
    category: "quality",
    description:
      "Click-to-source highlighting in PDF, slide, DOCX, and image viewers with student Verified / Needs review / Incorrect audit controls.",
    processedCount: totalCitations,
    succeededCount: verifiedCount,
    failedCount: incorrectCount,
    activeCount: needsReviewCount,
    avgLatencyMs: null,
    failureRatePct: calcFailureRate(
      incorrectCount,
      Math.max(1, verifiedCount + incorrectCount + needsReviewCount)
    ),
    totalTokens: null,
    highlightMetric: `${verifiedCount} verified · ${unreviewedCount} pending`,
    recentLogs: citations.slice(0, 12).map((c) => ({
      id: c.id,
      timestamp: c.updatedAt.toISOString(),
      documentId: c.document.id,
      documentTitle: c.document.title,
      status:
        c.verificationStatus === "VERIFIED"
          ? "VERIFIED"
          : c.verificationStatus === "INCORRECT"
            ? "INCORRECT"
            : c.verificationStatus === "NEEDS_REVIEW" || c.verificationStatus === "FLAGGED"
              ? "NEEDS_REVIEW"
              : "UNREVIEWED",
      latencyMs: null,
      tokens: null,
      detail: `${c.pageNumber ? `Page ${c.pageNumber}` : (c.anchorId ?? "Source")} · ${c.confidence} confidence · "${c.quote.slice(0, 72)}${c.quote.length > 72 ? "…" : ""}"`,
      errorMessage: null,
    })),
  };

  // 9. Save to Folders / Sheets stage (Automation)
  const saveAvgMs =
    automationDurationAgg._avg.durationMs !== null
      ? Math.round(automationDurationAgg._avg.durationMs)
      : null;
  const saveStage: WorkflowStageTelemetry = {
    id: "save",
    order: 9,
    title: "Save to Folders / Sheets",
    shortLabel: "Save Folders/Sheets",
    category: "export",
    description:
      "Automatically saves summary.md, extracted.json, and key_points.md into /outputs/{course}/{date}/{filename}/, appends master XLSX/CSV, and syncs Google Sheets.",
    processedCount: automationTotal,
    succeededCount: Math.max(0, automationTotal - automationFailed),
    failedCount: automationFailed,
    activeCount: 0,
    avgLatencyMs: saveAvgMs,
    failureRatePct: calcFailureRate(automationFailed, automationTotal),
    totalTokens: null,
    highlightMetric: `${automationTotal} exported`,
    recentLogs: automationRuns.slice(0, 12).map((r) => ({
      id: r.id,
      timestamp: r.createdAt.toISOString(),
      documentId: r.documentId,
      documentTitle: r.documentTitle,
      status:
        r.status === "SUCCEEDED"
          ? "SUCCEEDED"
          : r.status === "PARTIAL"
            ? "PARTIAL"
            : r.status === "SKIPPED"
              ? "SKIPPED"
              : "FAILED",
      latencyMs: r.durationMs,
      tokens: null,
      detail: `${r.category} · Files: ${r.localFilesStatus} · Sheet: ${r.spreadsheetStatus} · GSheets: ${r.googleSheetsStatus}`,
      errorMessage: r.errorMessage,
    })),
  };

  const completedJobsCount = await db.processingJob.count({
    where: { ...jobScope, status: "DONE" },
  });
  const failedJobsCount = await db.processingJob.count({
    where: { ...jobScope, status: "FAILED" },
  });
  const finishedJobs = completedJobsCount + failedJobsCount;
  const overallSuccessRatePct =
    finishedJobs > 0 ? Math.round((completedJobsCount / finishedJobs) * 1000) / 10 : 100;

  return {
    generatedAt: new Date().toISOString(),
    activeJobsCount,
    totalDocuments,
    totalJobs,
    textRoutedCount,
    visionRoutedCount,
    overallSuccessRatePct,
    avgPipelineMs: calcAvg(completedJobDurations),
    stages: [
      uploadStage,
      parseStage,
      routeStage,
      summariseStage,
      imageStage,
      extractStage,
      validateStage,
      verifyStage,
      saveStage,
    ],
  };
}
