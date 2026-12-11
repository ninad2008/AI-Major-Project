import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { deleteDocumentStorage, saveOriginalFile } from "@/lib/storage";
import { AiService } from "@/lib/ai/service";
import type { AiProviderTransport } from "@/lib/ai/types";
import { createProcessingJob, executePipelineJob, retryPipelineStep } from "@/lib/pipeline/runner";
import {
  DOCUMENT_SUMMARISATION_PROMPT,
  IMAGE_UNDERSTANDING_PROMPT,
  INFORMATION_EXTRACTION_PROMPT,
} from "@/lib/prompts";
import { createScannedImagePdf, createTextPdf } from "@/lib/parsers/__tests__/fixtures";

describe("Background Processing Pipeline", () => {
  const createdDocumentIds: string[] = [];

  afterAll(async () => {
    for (const docId of createdDocumentIds) {
      await prisma.document.delete({ where: { id: docId } }).catch(() => {});
      await deleteDocumentStorage(docId).catch(() => {});
    }
  });

  async function seedTestDocument(options: { title: string; filename: string; buffer: Buffer }) {
    const doc = await prisma.document.create({
      data: {
        title: options.title,
        originalFilename: options.filename,
        mimeType: "application/pdf",
        type: "PDF",
        sizeBytes: options.buffer.length,
        storagePath: "pending",
        status: "UPLOADED",
      },
    });
    createdDocumentIds.push(doc.id);

    const storagePath = await saveOriginalFile(doc.id, ".pdf", options.buffer);
    await prisma.document.update({
      where: { id: doc.id },
      data: { storagePath },
    });

    return doc;
  }

  it("executes full text-path pipeline: parse -> route(text) -> 3 prompts -> validate -> save", async () => {
    const pdfBuffer = createTextPdf(
      [
        [
          "BIO 204 Syllabus and Enzyme Kinetics",
          "Instructor: Prof. Elena Vasquez. Midterm Examination is October 18.",
          "Km is defined as the substrate concentration at half-maximal velocity (Vmax / 2).",
        ],
      ],
      { title: "BIO 204 Syllabus" }
    );

    const doc = await seedTestDocument({
      title: "BIO 204 Syllabus",
      filename: "bio204-syllabus.pdf",
      buffer: pdfBuffer,
    });

    const job = await createProcessingJob(doc.id);
    expect(job.status).toBe("QUEUED");
    expect(job.steps).toHaveLength(4);

    const mockAi = new AiService({
      apiKey: "",
      defaultModel: "gemini-2.5-flash",
      mockMode: true,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 0,
      mockDelayMs: 0,
      logSink: () => {},
    });

    const completed = await executePipelineJob(job.id, { aiService: mockAi });

    expect(completed.status).toBe("DONE");
    expect(completed.hasPartialFailure).toBe(false);
    expect(completed.routePath).toBe("text");
    expect(completed.steps.every((s) => s.status === "SUCCEEDED")).toBe(true);

    const citationsCount = await prisma.citation.count({ where: { documentId: doc.id } });
    expect(citationsCount).toBeGreaterThan(0);

    const analysisRuns = await prisma.analysisRun.findMany({ where: { documentId: doc.id } });
    expect(analysisRuns).toHaveLength(1);
    expect(analysisRuns[0].executiveSummary.length).toBeGreaterThan(20);
  });

  it("routes scanned PDFs through the vision path with PDF attachments", async () => {
    const scannedPdf = createScannedImagePdf(2);
    const doc = await seedTestDocument({
      title: "Scanned Lecture Handout",
      filename: "scanned-handout.pdf",
      buffer: scannedPdf,
    });

    const job = await createProcessingJob(doc.id);
    const observedAttachmentCounts: number[] = [];

    const spyTransport: AiProviderTransport = {
      mode: "mock",
      async generate(params) {
        observedAttachmentCounts.push(params.attachments.length);
        const payload =
          params.operation === "pipeline:summarisation"
            ? DOCUMENT_SUMMARISATION_PROMPT.mockOutput
            : params.operation === "pipeline:image_understanding"
              ? IMAGE_UNDERSTANDING_PROMPT.mockOutput
              : INFORMATION_EXTRACTION_PROMPT.mockOutput;
        return {
          text: JSON.stringify(payload),
          usage: { promptTokens: 300, outputTokens: 120, totalTokens: 420 },
        };
      },
    };

    const ai = new AiService({
      apiKey: "test",
      defaultModel: "gemini-2.5-flash",
      mockMode: false,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 0,
      transport: spyTransport,
      logSink: () => {},
    });

    const completed = await executePipelineJob(job.id, { aiService: ai });

    expect(completed.status).toBe("DONE");
    expect(completed.routePath).toBe("vision");
    expect(completed.document.requiresVisionOcr).toBe(true);
    // All 3 prompt steps received the scanned PDF attachment on the vision path
    expect(observedAttachmentCounts).toEqual([1, 1, 1]);
  });

  it("handles partial failure (one prompt fails, others still save) and allows retry per step", async () => {
    const pdfBuffer = createTextPdf([
      [
        "Thermodynamics Review Notes",
        "Gibbs free energy change determines spontaneity at constant temperature and pressure.",
        "Formula: delta G = delta H - T * delta S. Final exam deadline is December 12.",
      ],
    ]);

    const doc = await seedTestDocument({
      title: "Thermodynamics Review",
      filename: "thermo-review.pdf",
      buffer: pdfBuffer,
    });

    const job = await createProcessingJob(doc.id);

    let failExtraction = true;
    const calledOperations: string[] = [];

    const partialFailTransport: AiProviderTransport = {
      mode: "live",
      async generate(params) {
        calledOperations.push(params.operation);

        if (params.operation === "pipeline:information_extraction" && failExtraction) {
          const err = new Error("API_KEY_INVALID");
          Object.assign(err, { status: 401 });
          throw err;
        }

        const payload =
          params.operation === "pipeline:summarisation"
            ? DOCUMENT_SUMMARISATION_PROMPT.mockOutput
            : params.operation === "pipeline:image_understanding"
              ? IMAGE_UNDERSTANDING_PROMPT.mockOutput
              : INFORMATION_EXTRACTION_PROMPT.mockOutput;

        return {
          text: JSON.stringify(payload),
          usage: { promptTokens: 150, outputTokens: 80, totalTokens: 230 },
        };
      },
    };

    const ai = new AiService({
      apiKey: "test",
      defaultModel: "gemini-2.5-flash",
      mockMode: false,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 0,
      transport: partialFailTransport,
      logSink: () => {},
    });

    // 1. Initial run: Information Extraction fails, Summarisation & Image Understanding still save
    const firstRun = await executePipelineJob(job.id, { aiService: ai });
    expect(firstRun.status).toBe("DONE");
    expect(firstRun.hasPartialFailure).toBe(true);

    const summaryStep = firstRun.steps.find((s) => s.stepKey === "SUMMARISATION");
    const imageStep = firstRun.steps.find((s) => s.stepKey === "IMAGE_UNDERSTANDING");
    const extractStep = firstRun.steps.find((s) => s.stepKey === "INFORMATION_EXTRACTION");

    expect(summaryStep?.status).toBe("SUCCEEDED");
    expect(summaryStep?.output).not.toBeNull();
    expect(imageStep?.status).toBe("SUCCEEDED");
    expect(imageStep?.output).not.toBeNull();
    expect(extractStep?.status).toBe("FAILED");
    expect(extractStep?.errorMessage).toBeTruthy();

    // 2. Retry ONLY the failed INFORMATION_EXTRACTION step
    failExtraction = false;
    calledOperations.length = 0;

    const recovered = await retryPipelineStep(job.id, "INFORMATION_EXTRACTION", {
      aiService: ai,
    });

    expect(calledOperations).toEqual(["pipeline:information_extraction"]);
    expect(recovered.status).toBe("DONE");
    expect(recovered.hasPartialFailure).toBe(false);

    const retriedSummary = recovered.steps.find((s) => s.stepKey === "SUMMARISATION");
    const retriedExtract = recovered.steps.find((s) => s.stepKey === "INFORMATION_EXTRACTION");
    expect(retriedSummary?.attemptCount).toBe(1);
    expect(retriedExtract?.attemptCount).toBe(2);
    expect(retriedExtract?.status).toBe("SUCCEEDED");
    expect(retriedExtract?.output).not.toBeNull();
  });
});
