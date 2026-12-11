import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { Type } from "@google/genai";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isAiMockMode, isGeminiConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { getAiService } from "@/lib/ai";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { ImageUnderstandingOutput } from "@/lib/prompts/image-understanding";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import { appendRowToGoogleSheets } from "@/lib/automation/google-sheets";
import {
  getOutputsRoot,
  resolveSafeOutputPath,
  sanitizeFolderSegment,
} from "@/lib/automation/outputs-fs";
import {
  buildMasterXlsxBuffer,
  parseMasterCsv,
  serializeMasterCsv,
} from "@/lib/automation/spreadsheet";
import type {
  AutomationRunDTO,
  AutomationSettingsDTO,
  MasterSpreadsheetRow,
} from "@/lib/automation/types";

const DEFAULT_SETTINGS_ID = "default";

const CourseClassificationSchema = z.object({
  courseOrCategory: z.string().min(1).max(60),
});

export async function getOrCreateAutomationSettings(
  db: PrismaClient = prisma
): Promise<AutomationSettingsDTO> {
  const row = await db.automationSettings.upsert({
    where: { id: DEFAULT_SETTINGS_ID },
    update: {},
    create: {
      id: DEFAULT_SETTINGS_ID,
      enabled: true,
      autoCategoriseByCourse: true,
      defaultCategory: "General-Studies",
      saveLocalOutputs: true,
      updateMasterSpreadsheet: true,
      syncGoogleSheets: false,
      googleSheetTabName: "StudyLens Log",
    },
  });

  return {
    id: row.id,
    enabled: row.enabled,
    autoCategoriseByCourse: row.autoCategoriseByCourse,
    defaultCategory: row.defaultCategory,
    saveLocalOutputs: row.saveLocalOutputs,
    updateMasterSpreadsheet: row.updateMasterSpreadsheet,
    syncGoogleSheets: row.syncGoogleSheets,
    googleSheetTabName: row.googleSheetTabName,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updateAutomationSettings(
  patch: Partial<{
    enabled: boolean;
    autoCategoriseByCourse: boolean;
    defaultCategory: string;
    saveLocalOutputs: boolean;
    updateMasterSpreadsheet: boolean;
    syncGoogleSheets: boolean;
    googleSheetTabName: string;
  }>,
  db: PrismaClient = prisma
): Promise<AutomationSettingsDTO> {
  await getOrCreateAutomationSettings(db);

  const cleanedPatch = {
    ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    ...(patch.autoCategoriseByCourse !== undefined
      ? { autoCategoriseByCourse: patch.autoCategoriseByCourse }
      : {}),
    ...(patch.defaultCategory !== undefined
      ? { defaultCategory: sanitizeFolderSegment(patch.defaultCategory, "General-Studies") }
      : {}),
    ...(patch.saveLocalOutputs !== undefined ? { saveLocalOutputs: patch.saveLocalOutputs } : {}),
    ...(patch.updateMasterSpreadsheet !== undefined
      ? { updateMasterSpreadsheet: patch.updateMasterSpreadsheet }
      : {}),
    ...(patch.syncGoogleSheets !== undefined ? { syncGoogleSheets: patch.syncGoogleSheets } : {}),
    ...(patch.googleSheetTabName !== undefined
      ? { googleSheetTabName: patch.googleSheetTabName.trim() || "StudyLens Log" }
      : {}),
  };

  const updated = await db.automationSettings.update({
    where: { id: DEFAULT_SETTINGS_ID },
    data: cleanedPatch,
  });

  return {
    id: updated.id,
    enabled: updated.enabled,
    autoCategoriseByCourse: updated.autoCategoriseByCourse,
    defaultCategory: updated.defaultCategory,
    saveLocalOutputs: updated.saveLocalOutputs,
    updateMasterSpreadsheet: updated.updateMasterSpreadsheet,
    syncGoogleSheets: updated.syncGoogleSheets,
    googleSheetTabName: updated.googleSheetTabName,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function inferCategoryFromText(text: string, fallback: string): string {
  // 1. Detect explicit university course codes like "PHYS 204", "CS 310", "ECON-101", "DATA220"
  const courseCodeMatch = text.match(/\b([A-Z]{2,5})[\s-]?(\d{3}[A-Z]?)\b/);
  if (courseCodeMatch) {
    return sanitizeFolderSegment(`${courseCodeMatch[1]}-${courseCodeMatch[2]}`, fallback);
  }

  // 2. Subject keyword heuristics
  const lower = text.toLowerCase();
  const subjectRules: Array<[RegExp, string]> = [
    [/thermodynamics|carnot|entropy|physics|mechanics|quantum/, "Physics"],
    [/microeconomics|macroeconomics|economics|supply and demand|mankiw/, "Economics"],
    [
      /raft|consensus|distributed systems|algorithm|data structure|operating system/,
      "Computer-Science",
    ],
    [/overfitting|validation loss|machine learning|neural|f1 score|data science/, "Data-Science"],
    [/calculus|integral|derivative|linear algebra|differential equation|riemann/, "Mathematics"],
    [/chem lab|chemistry|stoichiometry|organic|molecule/, "Chemistry"],
    [/biology|cellular|mitochondria|genetics|anatomy/, "Biology"],
    [/timetable|schedule|syllabus|whiteboard/, "Course-Schedule"],
  ];

  for (const [rx, label] of subjectRules) {
    if (rx.test(lower)) {
      return label;
    }
  }

  return sanitizeFolderSegment(fallback, "General-Studies");
}

async function resolveCourseCategory(params: {
  collectionName?: string | null;
  title: string;
  filename: string;
  sampleText: string;
  settings: AutomationSettingsDTO;
}): Promise<string> {
  if (params.collectionName && params.collectionName.trim().length > 0) {
    return sanitizeFolderSegment(params.collectionName, params.settings.defaultCategory);
  }

  if (!params.settings.autoCategoriseByCourse) {
    return sanitizeFolderSegment(params.settings.defaultCategory, "General-Studies");
  }

  const combinedText = `${params.title}\n${params.filename}\n${params.sampleText.slice(0, 1400)}`;
  const heuristic = inferCategoryFromText(combinedText, params.settings.defaultCategory);

  // If an explicit course code (e.g., PHYS-204) was detected, use it deterministically without extra tokens
  if (/^[A-Z]{2,5}-\d{3}[A-Z]?$/.test(heuristic)) {
    return heuristic;
  }

  // In live Gemini mode, ask AI for a clean course/subject folder label when no course code was found
  if (!isAiMockMode() && isGeminiConfigured()) {
    try {
      const ai = getAiService();
      const res = await ai.generate({
        operation: "automation:categorise-course",
        systemInstruction:
          "Classify the academic document into a concise course code (e.g., PHYS-204, CS-310) or subject folder name (e.g., Microeconomics, Calculus, Organic-Chemistry). Return JSON only.",
        prompt: `Title: ${params.title}\nFilename: ${params.filename}\nExcerpt:\n${params.sampleText.slice(0, 1200)}`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            courseOrCategory: { type: Type.STRING },
          },
          required: ["courseOrCategory"],
        },
        zodSchema: CourseClassificationSchema,
        temperature: 0.1,
        maxRetries: 1,
        timeoutMs: 12_000,
      });
      return sanitizeFolderSegment(res.data.courseOrCategory, heuristic);
    } catch {
      return heuristic;
    }
  }

  return heuristic;
}

function buildSummaryMarkdown(params: {
  title: string;
  filename: string;
  documentType: string;
  category: string;
  dateStr: string;
  qualityRating: string | null;
  summarisation: DocumentSummarisationOutput | null;
  imageUnderstanding: ImageUnderstandingOutput | null;
}): string {
  const lines: string[] = [
    `# ${params.title}`,
    "",
    `- **Filename:** \`${params.filename}\``,
    `- **Format:** ${params.documentType}`,
    `- **Course / Category:** ${params.category}`,
    `- **Processed Date:** ${params.dateStr}`,
    ...(params.qualityRating ? [`- **Readability Quality:** ${params.qualityRating}`] : []),
    "",
    "## Executive Summary",
    "",
    params.summarisation?.shortSummary || "No summary generated.",
    "",
    "## Detailed Academic Summary",
    "",
    params.summarisation?.detailedSummary || "No detailed summary available.",
  ];

  if (params.summarisation?.firstYearExplanation) {
    const fy = params.summarisation.firstYearExplanation;
    lines.push(
      "",
      "## Simplified Explanation (First-Year Level)",
      "",
      fy.overview,
      "",
      `**Analogy:** ${fy.analogy}`,
      "",
      `**Why It Matters:** ${fy.whyItMatters}`
    );

    if (fy.prerequisiteTerms?.length) {
      lines.push("", "### Key Terms", "");
      for (const t of fy.prerequisiteTerms) {
        lines.push(`- **${t.term}:** ${t.plainDefinition}`);
      }
    }
  }

  if (params.imageUnderstanding?.imageDescription) {
    lines.push(
      "",
      "## Visual & OCR Notes",
      "",
      params.imageUnderstanding.imageDescription,
      `- **Overall Legibility:** ${params.imageUnderstanding.overallLegibility}`
    );
    if (params.imageUnderstanding.uncertainties?.length) {
      lines.push("", "### Uncertainties & Legibility Warnings", "");
      for (const u of params.imageUnderstanding.uncertainties) {
        lines.push(`- **${u.region}:** ${u.issue} (${u.reason})`);
      }
    }
  }

  return lines.join("\n") + "\n";
}

function buildKeyPointsMarkdown(params: {
  title: string;
  category: string;
  dateStr: string;
  summarisation: DocumentSummarisationOutput | null;
  extraction: InformationExtractionOutput | null;
}): string {
  const lines: string[] = [
    `# Key Points — ${params.title}`,
    "",
    `> Category: **${params.category}** · Exported: **${params.dateStr}**`,
    "",
  ];

  const keyPoints = params.summarisation?.keyPoints ?? [];
  if (keyPoints.length === 0) {
    lines.push("_No key points were extracted for this document._", "");
  } else {
    keyPoints.forEach((kp, idx) => {
      const pct = Math.round((kp.confidence ?? 0) * 100);
      lines.push(`## ${idx + 1}. ${kp.title}`);
      lines.push("");
      lines.push(kp.detail);
      lines.push("");
      lines.push(
        `- **Source:** ${kp.sourceReference?.location || "Source"}${kp.sourceReference?.region ? ` (${kp.sourceReference.region})` : ""}`
      );
      if (kp.sourceReference?.quote) {
        lines.push(`- **Verbatim Quote:** "${kp.sourceReference.quote}"`);
      }
      lines.push(`- **Confidence:** ${pct}%`);
      lines.push("");
    });
  }

  if (params.extraction?.actionItems?.length) {
    lines.push("## Action Items", "");
    for (const a of params.extraction.actionItems) {
      lines.push(`- [ ] ${a.action} _(Due: ${a.dueReference})_`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

function computeAverageConfidence(
  summarisation: DocumentSummarisationOutput | null,
  extraction: InformationExtractionOutput | null
): string {
  const scores: number[] = [];
  for (const kp of summarisation?.keyPoints ?? []) {
    if (typeof kp.confidence === "number") scores.push(kp.confidence);
  }
  if (extraction) {
    for (const list of [
      extraction.dates,
      extraction.deadlines,
      extraction.names,
      extraction.definitions,
      extraction.formulas,
      extraction.gradingCriteria,
      extraction.actionItems,
    ]) {
      for (const item of list ?? []) {
        if (typeof item.confidence === "number") scores.push(item.confidence);
      }
    }
  }

  if (scores.length === 0) return "N/A";
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  const pct = Math.round(avg * 100);
  const band = avg >= 0.85 ? "High" : avg >= 0.65 ? "Medium" : "Low";
  return `${pct}% (${band})`;
}

async function appendMasterSpreadsheetRow(
  row: MasterSpreadsheetRow,
  tabName: string
): Promise<string[]> {
  const root = getOutputsRoot();
  await fs.mkdir(root, { recursive: true });

  const csvPath = resolveSafeOutputPath("master-index.csv");
  const xlsxPath = resolveSafeOutputPath("master-index.xlsx");

  let existingRows: MasterSpreadsheetRow[] = [];
  try {
    const existingCsv = await fs.readFile(csvPath, "utf8");
    existingRows = parseMasterCsv(existingCsv);
  } catch {
    existingRows = [];
  }

  const nextRows = [...existingRows, row];
  const csvContent = serializeMasterCsv(nextRows);
  const xlsxBuffer = await buildMasterXlsxBuffer(nextRows, tabName);

  await fs.writeFile(csvPath, csvContent, "utf8");
  await fs.writeFile(xlsxPath, xlsxBuffer);

  return ["master-index.csv", "master-index.xlsx"];
}

function mapRunRow(row: {
  id: string;
  documentId: string | null;
  documentTitle: string;
  filename: string;
  documentType: string;
  category: string;
  outputDir: string | null;
  status: string;
  localFilesStatus: string;
  spreadsheetStatus: string;
  googleSheetsStatus: string;
  filesWrittenJson: string;
  rowSummaryJson: string | null;
  triggeredBy: string;
  durationMs: number;
  errorMessage: string | null;
  createdAt: Date;
}): AutomationRunDTO {
  return {
    id: row.id,
    documentId: row.documentId,
    documentTitle: row.documentTitle,
    filename: row.filename,
    documentType: row.documentType,
    category: row.category,
    outputDir: row.outputDir,
    status: (row.status as AutomationRunDTO["status"]) ?? "SUCCEEDED",
    localFilesStatus: row.localFilesStatus,
    spreadsheetStatus: row.spreadsheetStatus,
    googleSheetsStatus: row.googleSheetsStatus,
    filesWritten: safeJsonParse<string[]>(row.filesWrittenJson, []),
    rowSummary: safeJsonParse<MasterSpreadsheetRow | null>(row.rowSummaryJson, null),
    triggeredBy: row.triggeredBy === "manual" ? "manual" : "pipeline",
    durationMs: row.durationMs,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listAutomationRuns(
  limit = 40,
  db: PrismaClient = prisma,
  userId?: string
): Promise<AutomationRunDTO[]> {
  const rows = await db.automationRun.findMany({
    where: userId ? { userId } : undefined,
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map(mapRunRow);
}

export async function runAutomationForDocument(
  documentId: string,
  options: { triggeredBy?: "pipeline" | "manual"; db?: PrismaClient; force?: boolean } = {}
): Promise<AutomationRunDTO> {
  const db = options.db ?? prisma;
  const triggeredBy = options.triggeredBy ?? "pipeline";
  const startedAt = Date.now();

  const settings = await getOrCreateAutomationSettings(db);

  const doc = await db.document.findUnique({
    where: { id: documentId },
    include: {
      collection: true,
      sourceUnits: { orderBy: { unitIndex: "asc" }, take: 3 },
      citations: { select: { verificationStatus: true } },
      processingJobs: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: { steps: true },
      },
    },
  });

  if (!doc) {
    throw new AppError("DOCUMENT_NOT_FOUND", `Document "${documentId}" not found.`, 404);
  }

  // Respect global master switch when triggered automatically by pipeline
  if (!settings.enabled && !options.force && triggeredBy === "pipeline") {
    const skipped = await db.automationRun.create({
      data: {
        userId: doc.userId,
        documentId: doc.id,
        documentTitle: doc.title,
        filename: doc.originalFilename,
        documentType: doc.type,
        category: doc.collection?.name ?? settings.defaultCategory,
        status: "SKIPPED",
        localFilesStatus: "SKIPPED",
        spreadsheetStatus: "SKIPPED",
        googleSheetsStatus: "SKIPPED",
        filesWrittenJson: "[]",
        triggeredBy,
        durationMs: Math.max(1, Date.now() - startedAt),
        errorMessage: "Automation paused by global toggle.",
      },
    });
    return mapRunRow(skipped);
  }

  const latestJob = doc.processingJobs[0];
  const getStepData = <T>(stepKey: string): T | null => {
    const step = latestJob?.steps.find((s) => s.stepKey === stepKey);
    return safeJsonParse<T | null>(step?.outputJson, null);
  };

  const summarisation = getStepData<DocumentSummarisationOutput>("SUMMARISATION");
  const imageUnderstanding = getStepData<ImageUnderstandingOutput>("IMAGE_UNDERSTANDING");
  const extraction = getStepData<InformationExtractionOutput>("INFORMATION_EXTRACTION");

  const sampleText = [
    summarisation?.shortSummary ?? "",
    ...doc.sourceUnits.map((u) => u.textContent),
  ]
    .join("\n")
    .trim();

  const category = await resolveCourseCategory({
    collectionName: doc.collection?.name,
    title: doc.title,
    filename: doc.originalFilename,
    sampleText,
    settings,
  });

  const dateStr = new Date().toISOString().slice(0, 10);
  const fileBaseSlug = sanitizeFolderSegment(
    path.basename(doc.originalFilename, path.extname(doc.originalFilename)),
    doc.id
  );
  const outputRelDir = `${category}/${dateStr}/${fileBaseSlug}`;

  const verifiedCount = doc.citations.filter((c) => c.verificationStatus === "VERIFIED").length;
  const totalCitations = doc.citations.length;
  const verificationStatus =
    totalCitations > 0 ? `${verifiedCount}/${totalCitations} verified` : "Unreviewed (0 citations)";

  const keyDates =
    (extraction?.dates ?? [])
      .map((d) => `${d.dateText}: ${d.event}`)
      .slice(0, 5)
      .join("; ") || "None";

  const deadlines =
    (extraction?.deadlines ?? [])
      .map((d) => `${d.deliverable} (${d.dueDate})`)
      .slice(0, 5)
      .join("; ") || "None";

  const spreadsheetRow: MasterSpreadsheetRow = {
    filename: doc.originalFilename,
    type: doc.type,
    date: dateStr,
    summary: summarisation?.shortSummary || "Summary not available.",
    keyDates,
    deadlines,
    confidence: computeAverageConfidence(summarisation, extraction),
    verificationStatus,
  };

  const filesWritten: string[] = [];
  const errors: string[] = [];

  // 1. Organised Server Folder: /outputs/{course or category}/{date}/{filename}/
  let localFilesStatus = "SKIPPED";
  if (settings.saveLocalOutputs) {
    try {
      const targetAbsDir = resolveSafeOutputPath(outputRelDir);
      await fs.mkdir(targetAbsDir, { recursive: true });

      const summaryMd = buildSummaryMarkdown({
        title: doc.title,
        filename: doc.originalFilename,
        documentType: doc.type,
        category,
        dateStr,
        qualityRating: doc.qualityRating,
        summarisation,
        imageUnderstanding,
      });

      const keyPointsMd = buildKeyPointsMarkdown({
        title: doc.title,
        category,
        dateStr,
        summarisation,
        extraction,
      });

      const extractedPayload = {
        documentId: doc.id,
        title: doc.title,
        filename: doc.originalFilename,
        type: doc.type,
        category,
        processedDate: dateStr,
        qualityRating: doc.qualityRating,
        confidence: spreadsheetRow.confidence,
        verificationStatus,
        summarisation,
        imageUnderstanding,
        informationExtraction: extraction,
      };

      const summaryRel = `${outputRelDir}/summary.md`;
      const extractedRel = `${outputRelDir}/extracted.json`;
      const keyPointsRel = `${outputRelDir}/key_points.md`;

      await Promise.all([
        fs.writeFile(resolveSafeOutputPath(summaryRel), summaryMd, "utf8"),
        fs.writeFile(
          resolveSafeOutputPath(extractedRel),
          JSON.stringify(extractedPayload, null, 2) + "\n",
          "utf8"
        ),
        fs.writeFile(resolveSafeOutputPath(keyPointsRel), keyPointsMd, "utf8"),
      ]);

      filesWritten.push(summaryRel, extractedRel, keyPointsRel);
      localFilesStatus = "WRITTEN";
    } catch (err) {
      localFilesStatus = "FAILED";
      errors.push(`Local folder write failed: ${err instanceof Error ? err.message : "unknown"}`);
    }
  }

  // 2. Master Spreadsheet (XLSX + CSV)
  let spreadsheetStatus = "SKIPPED";
  if (settings.updateMasterSpreadsheet) {
    try {
      const sheetFiles = await appendMasterSpreadsheetRow(
        spreadsheetRow,
        settings.googleSheetTabName
      );
      filesWritten.push(...sheetFiles);
      spreadsheetStatus = "APPENDED";
    } catch (err) {
      spreadsheetStatus = "FAILED";
      errors.push(
        `Master spreadsheet update failed: ${err instanceof Error ? err.message : "unknown"}`
      );
    }
  }

  // 3. Optional Google Sheets Sync
  let googleSheetsStatus = "SKIPPED";
  if (settings.syncGoogleSheets) {
    const syncResult = await appendRowToGoogleSheets(spreadsheetRow, settings.googleSheetTabName);
    googleSheetsStatus = syncResult.status;
    if (syncResult.status === "FAILED") {
      errors.push(`Google Sheets sync failed: ${syncResult.message}`);
    }
  }

  const anySuccess =
    localFilesStatus === "WRITTEN" ||
    spreadsheetStatus === "APPENDED" ||
    googleSheetsStatus === "SYNCED";
  const overallStatus =
    errors.length === 0
      ? anySuccess
        ? "SUCCEEDED"
        : "SKIPPED"
      : anySuccess
        ? "PARTIAL"
        : "FAILED";

  const savedRun = await db.automationRun.create({
    data: {
      userId: doc.userId,
      documentId: doc.id,
      documentTitle: doc.title,
      filename: doc.originalFilename,
      documentType: doc.type,
      category,
      outputDir: localFilesStatus === "WRITTEN" ? outputRelDir : null,
      status: overallStatus,
      localFilesStatus,
      spreadsheetStatus,
      googleSheetsStatus,
      filesWrittenJson: JSON.stringify(filesWritten),
      rowSummaryJson: JSON.stringify(spreadsheetRow),
      triggeredBy,
      durationMs: Math.max(1, Date.now() - startedAt),
      errorMessage: errors.length > 0 ? errors.join(" | ") : null,
    },
  });

  return mapRunRow(savedRun);
}

export async function exportAllReadyDocuments(
  db: PrismaClient = prisma,
  userId?: string
): Promise<AutomationRunDTO[]> {
  const readyDocs = await db.document.findMany({
    where: {
      status: "READY",
      ...(userId ? { userId } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  const results: AutomationRunDTO[] = [];
  for (const doc of readyDocs) {
    const run = await runAutomationForDocument(doc.id, {
      triggeredBy: "manual",
      db,
      force: true,
    });
    results.push(run);
  }
  return results;
}
