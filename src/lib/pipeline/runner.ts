import "server-only";
import type { JobStepKey, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { readStoredFile, saveEmbeddedAssetFile } from "@/lib/storage";
import { parseDocumentBuffer } from "@/lib/parsers";
import {
  buildCorruptedFileDiagnostic,
  buildDiagnosticPromptGuardrail,
  DocumentInputError,
  parseDiagnosticsJson,
  type DocumentDiagnostic,
} from "@/lib/document-quality";
import {
  AiServiceError,
  getAiService,
  resolveDocumentAiRoute,
  type AiMediaAttachment,
  type AiRoutePath,
  type AiService,
} from "@/lib/ai";
import {
  BUILT_IN_PROMPT_SLUGS,
  getBuiltInPromptDefinition,
  renderPromptTemplate,
  type BuiltInPromptSlug,
  type DocumentSummarisationOutput,
  type ImageUnderstandingOutput,
  type InformationExtractionOutput,
} from "@/lib/prompts";
import { ensureBuiltInPromptsSeeded, getPromptTemplateBySlug } from "@/lib/prompts/registry";
import {
  syncImageUnderstandingResults,
  syncInformationExtractionResults,
  syncSummarisationResults,
} from "@/lib/pipeline/persist-results";
import { runAutomationForDocument } from "@/lib/automation/engine";
import {
  JOB_STATUS_LABELS,
  JOB_STEP_LABELS,
  JOB_STEP_ORDER,
  type JobStatusValue,
  type JobStepKeyValue,
  type ParseStepOutput,
  type ProcessingJobSnapshot,
} from "@/lib/pipeline/types";

const MAX_VISION_EMBEDDED_ASSETS = 12;

export interface PipelineDependencies {
  db?: PrismaClient;
  aiService?: AiService;
  skipAutomation?: boolean;
}

const globalForPipeline = globalThis as unknown as {
  activePipelineJobs?: Map<string, Promise<void>>;
};

function getActiveJobMap(): Map<string, Promise<void>> {
  if (!globalForPipeline.activePipelineJobs) {
    globalForPipeline.activePipelineJobs = new Map();
  }
  return globalForPipeline.activePipelineJobs;
}

function stepKeyToPromptSlug(stepKey: JobStepKey): BuiltInPromptSlug | null {
  switch (stepKey) {
    case "SUMMARISATION":
      return BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION;
    case "IMAGE_UNDERSTANDING":
      return BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING;
    case "INFORMATION_EXTRACTION":
      return BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION;
    case "PARSE":
    default:
      return null;
  }
}

export async function createProcessingJob(
  documentId: string,
  db: PrismaClient = prisma
): Promise<ProcessingJobSnapshot> {
  const job = await db.processingJob.create({
    data: {
      documentId,
      status: "QUEUED",
      steps: {
        create: JOB_STEP_ORDER.map((stepKey) => ({
          stepKey,
          label: JOB_STEP_LABELS[stepKey],
          status: "PENDING",
          promptSlug: stepKeyToPromptSlug(stepKey),
        })),
      },
    },
    select: { id: true },
  });

  return getJobSnapshot(job.id, db);
}

export async function getJobSnapshot(
  jobId: string,
  db: PrismaClient = prisma
): Promise<ProcessingJobSnapshot> {
  const job = await db.processingJob.findUnique({
    where: { id: jobId },
    include: {
      document: {
        select: {
          id: true,
          title: true,
          originalFilename: true,
          type: true,
          sizeBytes: true,
          pageCount: true,
          requiresVisionOcr: true,
          scanQuality: true,
          qualityRating: true,
          diagnosticsJson: true,
          manualNotes: true,
          status: true,
        },
      },
      steps: true,
    },
  });

  if (!job) {
    throw new AppError("JOB_NOT_FOUND", "Processing job not found.", 404);
  }

  const orderedSteps = [...job.steps].sort(
    (a, b) => JOB_STEP_ORDER.indexOf(a.stepKey) - JOB_STEP_ORDER.indexOf(b.stepKey)
  );

  return {
    id: job.id,
    documentId: job.documentId,
    status: job.status as JobStatusValue,
    statusLabel: JOB_STATUS_LABELS[job.status as JobStatusValue],
    routePath: job.routePath,
    routeReason: job.routeReason,
    hasPartialFailure: job.hasPartialFailure,
    errorMessage: job.errorMessage,
    startedAt: job.startedAt?.toISOString() ?? null,
    completedAt: job.completedAt?.toISOString() ?? null,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    document: {
      id: job.document.id,
      title: job.document.title,
      originalFilename: job.document.originalFilename,
      type: job.document.type,
      sizeBytes: job.document.sizeBytes,
      pageCount: job.document.pageCount,
      requiresVisionOcr: job.document.requiresVisionOcr,
      scanQuality: job.document.scanQuality,
      qualityRating: job.document.qualityRating,
      diagnostics: parseDiagnosticsJson(job.document.diagnosticsJson),
      manualNotes: job.document.manualNotes,
      status: job.document.status,
    },
    steps: orderedSteps.map((step) => ({
      id: step.id,
      stepKey: step.stepKey as JobStepKeyValue,
      label: step.label,
      status: step.status,
      attemptCount: step.attemptCount,
      promptSlug: step.promptSlug,
      promptVersion: step.promptVersion,
      routePath: step.routePath,
      output: step.outputJson ? safeParseJson(step.outputJson) : null,
      latencyMs: step.latencyMs,
      totalTokens: step.totalTokens,
      errorCode: step.errorCode,
      errorMessage: step.errorMessage,
      startedAt: step.startedAt?.toISOString() ?? null,
      completedAt: step.completedAt?.toISOString() ?? null,
    })),
  };
}

function safeParseJson(raw: string): Record<string, unknown> | null {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function runParseStep(jobId: string, documentId: string, db: PrismaClient): Promise<boolean> {
  const startedAt = Date.now();

  await db.$transaction([
    db.processingJob.update({
      where: { id: jobId },
      data: {
        status: "PARSING",
        startedAt: new Date(),
        errorMessage: null,
      },
    }),
    db.document.update({
      where: { id: documentId },
      data: { status: "PARSING", errorMessage: null },
    }),
    db.processingStep.update({
      where: { jobId_stepKey: { jobId, stepKey: "PARSE" } },
      data: {
        status: "RUNNING",
        attemptCount: { increment: 1 },
        startedAt: new Date(),
        errorCode: null,
        errorMessage: null,
      },
    }),
  ]);

  try {
    const doc = await db.document.findUniqueOrThrow({ where: { id: documentId } });
    const fileBuffer = await readStoredFile(doc.storagePath);
    const parsed = await parseDocumentBuffer(fileBuffer, doc.type, doc.originalFilename);

    const savedAssets: {
      sourceUnitIndex?: number;
      filename: string;
      mimeType: string;
      sizeBytes: number;
      storagePath: string;
      width?: number;
      height?: number;
    }[] = [];

    for (let i = 0; i < parsed.embeddedImages.length; i += 1) {
      const img = parsed.embeddedImages[i];
      const assetPath = await saveEmbeddedAssetFile(doc.id, i + 1, img.filename, img.buffer);
      savedAssets.push({
        sourceUnitIndex: img.sourceUnitIndex,
        filename: img.filename,
        mimeType: img.mimeType,
        sizeBytes: img.buffer.length,
        storagePath: assetPath,
        width: img.width,
        height: img.height,
      });
    }

    const totalTextLen = parsed.units.reduce((sum, u) => sum + u.textContent.length, 0);
    // Respect explicit forceVision flag if user previously forced Vision Mode
    const effectiveRequiresVision = parsed.requiresVisionOcr || doc.requiresVisionOcr;
    const route = resolveDocumentAiRoute({
      type: doc.type,
      requiresVisionOcr: effectiveRequiresVision,
      sourceUnitTextLength: totalTextLen,
      embeddedAssetCount: savedAssets.length,
    });

    const parseOutput: ParseStepOutput = {
      pageCount: parsed.pageCount,
      sourceUnitCount: parsed.units.length,
      embeddedAssetCount: savedAssets.length,
      wordCount: parsed.metadata.wordCount,
      requiresVisionOcr: effectiveRequiresVision,
      scanQuality: parsed.scanQuality,
      routePath: route.routePath,
      routeReason: route.reason,
      ...(parsed.metadata.ocrReason ? { ocrReason: parsed.metadata.ocrReason } : {}),
    };

    await db.$transaction(async (tx) => {
      // Idempotent replace in case PARSE is retried
      await tx.sourceUnit.deleteMany({ where: { documentId: doc.id } });
      await tx.embeddedAsset.deleteMany({ where: { documentId: doc.id } });

      if (parsed.units.length > 0) {
        await tx.sourceUnit.createMany({
          data: parsed.units.map((unit) => ({
            documentId: doc.id,
            unitIndex: unit.unitIndex,
            unitLabel: unit.unitLabel,
            textContent: unit.textContent,
            htmlContent: unit.htmlContent ?? null,
            metadataJson: unit.metadata ? JSON.stringify(unit.metadata) : null,
          })),
        });
      }

      if (savedAssets.length > 0) {
        await tx.embeddedAsset.createMany({
          data: savedAssets.map((asset) => ({
            documentId: doc.id,
            sourceUnitIndex: asset.sourceUnitIndex ?? null,
            filename: asset.filename,
            mimeType: asset.mimeType,
            sizeBytes: asset.sizeBytes,
            storagePath: asset.storagePath,
            width: asset.width ?? null,
            height: asset.height ?? null,
          })),
        });
      }

      await tx.document.update({
        where: { id: doc.id },
        data: {
          pageCount: parsed.pageCount,
          requiresVisionOcr: effectiveRequiresVision,
          scanQuality: parsed.scanQuality,
          qualityRating: parsed.qualityRating,
          diagnosticsJson: JSON.stringify(parsed.diagnostics),
          metadataJson: JSON.stringify(parsed.metadata),
          status: "PARSED",
          errorMessage: null,
        },
      });

      await tx.processingJob.update({
        where: { id: jobId },
        data: {
          routePath: route.routePath,
          routeReason: route.reason,
        },
      });

      await tx.processingStep.update({
        where: { jobId_stepKey: { jobId, stepKey: "PARSE" } },
        data: {
          status: "SUCCEEDED",
          routePath: route.routePath,
          outputJson: JSON.stringify(parseOutput),
          latencyMs: Date.now() - startedAt,
          completedAt: new Date(),
        },
      });
    });

    return true;
  } catch (error) {
    const doc = await db.document
      .findUnique({ where: { id: documentId }, select: { originalFilename: true, type: true } })
      .catch(() => null);

    const diagnostic: DocumentDiagnostic =
      error instanceof DocumentInputError
        ? error.diagnostic
        : buildCorruptedFileDiagnostic(
            doc?.originalFilename ?? "uploaded file",
            doc?.type ?? "document",
            error instanceof Error ? error.message : "unexpected parse error"
          );

    const errorCode = error instanceof DocumentInputError ? error.code : "CORRUPTED_FILE";
    const message = diagnostic.explanation;

    await db.$transaction([
      db.processingStep.update({
        where: { jobId_stepKey: { jobId, stepKey: "PARSE" } },
        data: {
          status: "FAILED",
          errorCode,
          errorMessage: message,
          latencyMs: Date.now() - startedAt,
          completedAt: new Date(),
        },
      }),
      db.processingJob.update({
        where: { id: jobId },
        data: {
          status: "FAILED",
          errorMessage: `${diagnostic.title}: ${message}`,
          completedAt: new Date(),
        },
      }),
      db.document.update({
        where: { id: documentId },
        data: {
          status: "FAILED",
          qualityRating: "POOR",
          diagnosticsJson: JSON.stringify([diagnostic]),
          errorMessage: message,
        },
      }),
    ]);

    return false;
  }
}

async function loadDocumentInputsForStep(
  db: PrismaClient,
  documentId: string,
  stepKey: Exclude<JobStepKey, "PARSE">
): Promise<{
  title: string;
  originalFilename: string;
  sourceContextText: string;
  attachments: AiMediaAttachment[];
  routePath: AiRoutePath;
  diagnosticsGuardrail: string;
}> {
  const doc = await db.document.findUniqueOrThrow({
    where: { id: documentId },
    include: {
      sourceUnits: { orderBy: { unitIndex: "asc" } },
      embeddedAssets: { orderBy: { createdAt: "asc" }, take: MAX_VISION_EMBEDDED_ASSETS },
    },
  });

  const unitText = doc.sourceUnits
    .map((u) => (u.textContent.trim() ? `=== ${u.unitLabel} ===\n${u.textContent.trim()}` : ""))
    .filter(Boolean)
    .join("\n\n");

  const manualSection = doc.manualNotes?.trim()
    ? `=== Student Manual Notes & Transcription ===\n${doc.manualNotes.trim()}`
    : "";

  const sourceContextText = [unitText, manualSection].filter(Boolean).join("\n\n");
  const diagnostics = parseDiagnosticsJson(doc.diagnosticsJson);

  const route = resolveDocumentAiRoute({
    type: doc.type,
    requiresVisionOcr: doc.requiresVisionOcr,
    sourceUnitTextLength: sourceContextText.length,
    embeddedAssetCount: doc.embeddedAssets.length,
  });

  const attachments: AiMediaAttachment[] = [];
  let effectiveRoute: AiRoutePath = route.routePath;

  if (route.attachmentStrategy === "original_file" && doc.storagePath !== "pending") {
    const buffer = await readStoredFile(doc.storagePath);
    attachments.push({
      mimeType: doc.mimeType,
      data: buffer,
      label: doc.originalFilename,
    });
  } else if (route.attachmentStrategy === "embedded_assets") {
    for (const asset of doc.embeddedAssets) {
      const buffer = await readStoredFile(asset.storagePath);
      attachments.push({
        mimeType: asset.mimeType,
        data: buffer,
        label: asset.sourceUnitIndex
          ? `Unit ${asset.sourceUnitIndex} — ${asset.filename}`
          : asset.filename,
      });
    }
  } else if (stepKey === "IMAGE_UNDERSTANDING" && doc.embeddedAssets.length > 0) {
    // Text-based doc that also has extracted embedded images: feed them to Image Understanding via vision!
    effectiveRoute = "vision";
    for (const asset of doc.embeddedAssets) {
      const buffer = await readStoredFile(asset.storagePath);
      attachments.push({
        mimeType: asset.mimeType,
        data: buffer,
        label: asset.sourceUnitIndex
          ? `Unit ${asset.sourceUnitIndex} — ${asset.filename}`
          : asset.filename,
      });
    }
  }

  return {
    title: doc.title,
    originalFilename: doc.originalFilename,
    sourceContextText,
    attachments,
    routePath: effectiveRoute,
    diagnosticsGuardrail: buildDiagnosticPromptGuardrail(diagnostics),
  };
}

async function runPromptStep(
  jobId: string,
  documentId: string,
  stepKey: Exclude<JobStepKey, "PARSE">,
  deps: PipelineDependencies
): Promise<boolean> {
  const db = deps.db ?? prisma;
  const ai = deps.aiService ?? getAiService();
  const slug = stepKeyToPromptSlug(stepKey);
  if (!slug) return false;

  const jobStage: JobStatusValue =
    stepKey === "INFORMATION_EXTRACTION" ? "EXTRACTING" : "ANALYZING";

  await db.$transaction([
    db.processingJob.update({
      where: { id: jobId },
      data: { status: jobStage },
    }),
    db.document.update({
      where: { id: documentId },
      data: { status: "ANALYZING" },
    }),
    db.processingStep.update({
      where: { jobId_stepKey: { jobId, stepKey } },
      data: {
        status: "RUNNING",
        attemptCount: { increment: 1 },
        startedAt: new Date(),
        errorCode: null,
        errorMessage: null,
      },
    }),
  ]);

  const startedAt = Date.now();

  try {
    await ensureBuiltInPromptsSeeded(db);
    const { selectedVersion } = await getPromptTemplateBySlug(slug, undefined, db);
    const definition = getBuiltInPromptDefinition(slug);
    const input = await loadDocumentInputsForStep(db, documentId, stepKey);

    const sourceContentForPrompt =
      input.sourceContextText ||
      (input.attachments.length > 0
        ? "(Primary content is in the attached image/PDF visual inputs.)"
        : "not found — no extractable text or images present in this document.");

    const renderedPrompt = renderPromptTemplate(selectedVersion.userPromptTemplate, {
      documentTitle: `${input.title} (${input.originalFilename})`,
      additionalInstructions: input.diagnosticsGuardrail,
      sourceContent: sourceContentForPrompt,
    });

    const aiResult = await ai.generate({
      operation: `pipeline:${stepKey.toLowerCase()}`,
      systemInstruction: selectedVersion.systemInstruction,
      prompt: renderedPrompt,
      attachments: input.attachments,
      responseSchema: definition.responseSchema,
      zodSchema: definition.zodSchema,
      temperature: selectedVersion.temperature,
      routeHint: input.routePath,
      mockResponse: definition.mockOutput,
    });

    // Save normalized tables per prompt type
    if (stepKey === "SUMMARISATION") {
      await syncSummarisationResults(
        db,
        documentId,
        aiResult.metrics.model,
        aiResult.data as DocumentSummarisationOutput
      );
    } else if (stepKey === "IMAGE_UNDERSTANDING") {
      await syncImageUnderstandingResults(
        db,
        documentId,
        aiResult.metrics.model,
        aiResult.data as ImageUnderstandingOutput
      );
    } else if (stepKey === "INFORMATION_EXTRACTION") {
      await syncInformationExtractionResults(
        db,
        documentId,
        aiResult.metrics.model,
        aiResult.data as InformationExtractionOutput
      );
    }

    await db.processingStep.update({
      where: { jobId_stepKey: { jobId, stepKey } },
      data: {
        status: "SUCCEEDED",
        promptSlug: slug,
        promptVersion: selectedVersion.version,
        routePath: aiResult.metrics.routePath,
        outputJson: JSON.stringify(aiResult.data),
        latencyMs: aiResult.metrics.latencyMs,
        totalTokens: aiResult.metrics.usage.totalTokens,
        errorCode: null,
        errorMessage: null,
        completedAt: new Date(),
      },
    });

    return true;
  } catch (error) {
    const errorCode = error instanceof AiServiceError ? error.aiCode : "STEP_EXECUTION_ERROR";
    const errorMessage =
      error instanceof Error ? error.message : `Step ${stepKey} failed unexpectedly.`;

    await db.processingStep.update({
      where: { jobId_stepKey: { jobId, stepKey } },
      data: {
        status: "FAILED",
        errorCode,
        errorMessage,
        latencyMs: Date.now() - startedAt,
        completedAt: new Date(),
      },
    });

    return false;
  }
}

async function finalizeJobStatus(
  jobId: string,
  documentId: string,
  db: PrismaClient
): Promise<ProcessingJobSnapshot> {
  const steps = await db.processingStep.findMany({ where: { jobId } });
  const parseStep = steps.find((s) => s.stepKey === "PARSE");
  const promptSteps = steps.filter((s) => s.stepKey !== "PARSE");

  if (parseStep?.status === "FAILED") {
    await db.$transaction([
      db.processingJob.update({
        where: { id: jobId },
        data: {
          status: "FAILED",
          hasPartialFailure: false,
          errorMessage: parseStep.errorMessage ?? "Document parsing failed.",
          completedAt: new Date(),
        },
      }),
      db.document.update({
        where: { id: documentId },
        data: {
          status: "FAILED",
          errorMessage: parseStep.errorMessage ?? "Document parsing failed.",
        },
      }),
    ]);
    return getJobSnapshot(jobId, db);
  }

  const succeededPrompts = promptSteps.filter((s) => s.status === "SUCCEEDED");
  const failedPrompts = promptSteps.filter((s) => s.status === "FAILED");

  if (succeededPrompts.length === 0 && failedPrompts.length > 0) {
    const errMsg = `All AI steps failed (${failedPrompts.map((s) => s.label).join(", ")}). You can retry individual steps.`;
    await db.$transaction([
      db.processingJob.update({
        where: { id: jobId },
        data: {
          status: "FAILED",
          hasPartialFailure: false,
          errorMessage: errMsg,
          completedAt: new Date(),
        },
      }),
      db.document.update({
        where: { id: documentId },
        data: {
          status: "FAILED",
          errorMessage: errMsg,
        },
      }),
    ]);
  } else if (failedPrompts.length > 0) {
    const partialMsg = `Completed with partial failure: ${failedPrompts.map((s) => s.label).join(", ")} failed while ${succeededPrompts.length} step${succeededPrompts.length === 1 ? "" : "s"} saved successfully.`;
    await db.$transaction([
      db.processingJob.update({
        where: { id: jobId },
        data: {
          status: "DONE",
          hasPartialFailure: true,
          errorMessage: partialMsg,
          completedAt: new Date(),
        },
      }),
      db.document.update({
        where: { id: documentId },
        data: {
          status: "READY",
          errorMessage: partialMsg,
        },
      }),
    ]);
  } else {
    await db.$transaction([
      db.processingJob.update({
        where: { id: jobId },
        data: {
          status: "DONE",
          hasPartialFailure: false,
          errorMessage: null,
          completedAt: new Date(),
        },
      }),
      db.document.update({
        where: { id: documentId },
        data: {
          status: "READY",
          errorMessage: null,
        },
      }),
    ]);
  }

  return getJobSnapshot(jobId, db);
}

/**
 * Executes a full processing job: Parse -> Route -> 3 Prompts (with partial-failure isolation) -> Finalize.
 */
export async function executePipelineJob(
  jobId: string,
  deps: PipelineDependencies = {}
): Promise<ProcessingJobSnapshot> {
  const db = deps.db ?? prisma;
  const job = await db.processingJob.findUnique({
    where: { id: jobId },
    include: { steps: true },
  });

  if (!job) {
    throw new AppError("JOB_NOT_FOUND", "Processing job not found.", 404);
  }

  // 1. Parse + Route
  const parseStep = job.steps.find((s) => s.stepKey === "PARSE");
  if (!parseStep || parseStep.status !== "SUCCEEDED") {
    const parseOk = await runParseStep(job.id, job.documentId, db);
    if (!parseOk) {
      return getJobSnapshot(job.id, db);
    }
  }

  // Zero-fabrication guard: if document is completely empty (no text, no images, no manual notes),
  // halt before calling AI so we never invent content for blank files.
  const currentDoc = await db.document.findUnique({
    where: { id: job.documentId },
    select: { diagnosticsJson: true, manualNotes: true },
  });
  const currentDiagnostics = parseDiagnosticsJson(currentDoc?.diagnosticsJson);
  const isCompletelyEmpty =
    !currentDoc?.manualNotes?.trim() &&
    currentDiagnostics.some(
      (d) => d.code === "PARTIALLY_EMPTY_DOCUMENT" && d.metadata?.allEmpty === true
    );

  if (isCompletelyEmpty) {
    const emptyMsg =
      "No readable text or images were found in this document. AI extraction was skipped to avoid fabricating content—re-upload a clearer copy or use Edit Manually.";
    await db.$transaction([
      db.processingStep.updateMany({
        where: {
          jobId: job.id,
          stepKey: { in: ["SUMMARISATION", "IMAGE_UNDERSTANDING", "INFORMATION_EXTRACTION"] },
        },
        data: {
          status: "FAILED",
          errorCode: "EMPTY_DOCUMENT",
          errorMessage: emptyMsg,
          completedAt: new Date(),
        },
      }),
      db.processingJob.update({
        where: { id: job.id },
        data: {
          status: "FAILED",
          errorMessage: emptyMsg,
          completedAt: new Date(),
        },
      }),
      db.document.update({
        where: { id: job.documentId },
        data: {
          status: "FAILED",
          qualityRating: "POOR",
          errorMessage: emptyMsg,
        },
      }),
    ]);
    return getJobSnapshot(job.id, db);
  }

  // 2. Analyze: Document Summarisation & Image Understanding (isolated so failure in one never blocks the other)
  await runPromptStep(job.id, job.documentId, "SUMMARISATION", deps);
  await runPromptStep(job.id, job.documentId, "IMAGE_UNDERSTANDING", deps);

  // 3. Extract: Information Extraction
  await runPromptStep(job.id, job.documentId, "INFORMATION_EXTRACTION", deps);

  // 4. Finalize status (Done / Done with partial failure / Failed)
  const snapshot = await finalizeJobStatus(job.id, job.documentId, db);

  // 5. Post-processing Automation (organised outputs folder, master XLSX/CSV, optional Google Sheets)
  if (snapshot.status === "DONE" && !deps.skipAutomation) {
    try {
      await runAutomationForDocument(job.documentId, {
        triggeredBy: "pipeline",
        db,
      });
    } catch (err) {
      console.error(`[AUTOMATION_POST_PIPELINE_ERROR] doc=${job.documentId}`, err);
    }
  }

  return snapshot;
}

/**
 * Retries a single step in an existing processing job without overwriting succeeded sibling steps.
 * If PARSE is retried and succeeds while AI steps are still PENDING, continues those pending steps.
 */
export async function retryPipelineStep(
  jobId: string,
  stepKey: JobStepKeyValue,
  deps: PipelineDependencies = {}
): Promise<ProcessingJobSnapshot> {
  const db = deps.db ?? prisma;
  const job = await db.processingJob.findUnique({
    where: { id: jobId },
    include: { steps: true },
  });

  if (!job) {
    throw new AppError("JOB_NOT_FOUND", "Processing job not found.", 404);
  }

  if (stepKey === "PARSE") {
    const parseOk = await runParseStep(job.id, job.documentId, db);
    if (!parseOk) {
      return getJobSnapshot(job.id, db);
    }

    // Continue any pending AI steps after a recovered parse
    const refreshedSteps = await db.processingStep.findMany({ where: { jobId: job.id } });
    for (const key of ["SUMMARISATION", "IMAGE_UNDERSTANDING", "INFORMATION_EXTRACTION"] as const) {
      const step = refreshedSteps.find((s) => s.stepKey === key);
      if (!step || step.status === "PENDING") {
        await runPromptStep(job.id, job.documentId, key, deps);
      }
    }
    return finalizeJobStatus(job.id, job.documentId, db);
  }

  // Ensure PARSE has succeeded before retrying an AI prompt step
  const parseStep = job.steps.find((s) => s.stepKey === "PARSE");
  if (!parseStep || parseStep.status !== "SUCCEEDED") {
    throw new AppError(
      "PARSE_REQUIRED",
      "Document parsing must succeed before retrying an AI step. Retry Parse first.",
      409
    );
  }

  await runPromptStep(job.id, job.documentId, stepKey, deps);
  const snapshot = await finalizeJobStatus(job.id, job.documentId, db);

  if (snapshot.status === "DONE" && !deps.skipAutomation) {
    try {
      await runAutomationForDocument(job.documentId, {
        triggeredBy: "pipeline",
        db,
      });
    } catch (err) {
      console.error(`[AUTOMATION_POST_RETRY_ERROR] doc=${job.documentId}`, err);
    }
  }

  return snapshot;
}

/**
 * Fires a background pipeline job asynchronously without blocking the HTTP response.
 */
export function enqueuePipelineJob(jobId: string): void {
  const active = getActiveJobMap();
  if (active.has(jobId)) return;

  const task = new Promise<void>((resolve) => {
    setImmediate(() => {
      executePipelineJob(jobId)
        .catch((err) => {
          console.error(`[PIPELINE_JOB_ERROR] job=${jobId}`, err);
        })
        .finally(() => {
          active.delete(jobId);
          resolve();
        });
    });
  });

  active.set(jobId, task);
}

/**
 * Fires a single-step retry asynchronously in the background.
 */
export function enqueueStepRetry(jobId: string, stepKey: JobStepKeyValue): void {
  const active = getActiveJobMap();
  const lockKey = `${jobId}:${stepKey}`;
  if (active.has(jobId) || active.has(lockKey)) return;

  const task = new Promise<void>((resolve) => {
    setImmediate(() => {
      retryPipelineStep(jobId, stepKey)
        .catch((err) => {
          console.error(`[PIPELINE_STEP_RETRY_ERROR] job=${jobId} step=${stepKey}`, err);
        })
        .finally(() => {
          active.delete(lockKey);
          resolve();
        });
    });
  });

  active.set(lockKey, task);
}
