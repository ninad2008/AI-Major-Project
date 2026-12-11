import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DocumentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getWorkflowTelemetry } from "@/lib/workflow/telemetry";
import { buildWorkflowSvgString } from "@/lib/workflow/export-diagram";

describe("Workflow live telemetry & SVG export", () => {
  let testDocId = "";
  let testAutoRunId = "";

  beforeAll(async () => {
    const started = new Date(Date.now() - 1200);
    const completed = new Date();

    const doc = await prisma.document.create({
      data: {
        title: "Workflow Telemetry Test Document",
        originalFilename: "workflow-fixture.pdf",
        mimeType: "application/pdf",
        type: DocumentType.PDF,
        sizeBytes: 1024,
        storagePath: "uploads/test-workflow-fixture.pdf",
        pageCount: 2,
        qualityRating: "READABLE",
        status: "READY",
        citations: {
          create: [
            {
              itemKey: "wf-cit-1",
              pageNumber: 1,
              quote: "Verified citation sample",
              verificationStatus: "VERIFIED",
            },
            {
              itemKey: "wf-cit-2",
              pageNumber: 2,
              quote: "Incorrect citation sample",
              verificationStatus: "INCORRECT",
            },
          ],
        },
        processingJobs: {
          create: {
            status: "DONE",
            routePath: "text",
            routeReason: "Digital PDF text path",
            startedAt: started,
            completedAt: completed,
            steps: {
              create: [
                {
                  stepKey: "PARSE",
                  label: "Parse",
                  status: "SUCCEEDED",
                  latencyMs: 90,
                  startedAt: started,
                  completedAt: completed,
                },
                {
                  stepKey: "SUMMARISATION",
                  label: "Summarise",
                  status: "SUCCEEDED",
                  latencyMs: 310,
                  totalTokens: 450,
                  startedAt: started,
                  completedAt: completed,
                },
                {
                  stepKey: "IMAGE_UNDERSTANDING",
                  label: "Image Understand",
                  status: "SUCCEEDED",
                  latencyMs: 220,
                  totalTokens: 210,
                  startedAt: started,
                  completedAt: completed,
                },
                {
                  stepKey: "INFORMATION_EXTRACTION",
                  label: "Extract",
                  status: "FAILED",
                  latencyMs: 180,
                  errorCode: "AI_SCHEMA_MISMATCH",
                  errorMessage: "Simulated schema failure for telemetry test",
                  startedAt: started,
                  completedAt: completed,
                },
              ],
            },
          },
        },
      },
    });
    testDocId = doc.id;

    const autoRun = await prisma.automationRun.create({
      data: {
        documentId: doc.id,
        documentTitle: doc.title,
        filename: doc.originalFilename,
        documentType: "PDF",
        category: "PHYS-204",
        outputDir: "PHYS-204/2026-12-04/workflow-fixture",
        status: "SUCCEEDED",
        localFilesStatus: "WRITTEN",
        spreadsheetStatus: "APPENDED",
        googleSheetsStatus: "SKIPPED",
        durationMs: 42,
      },
    });
    testAutoRunId = autoRun.id;
  });

  afterAll(async () => {
    if (testAutoRunId) {
      await prisma.automationRun.deleteMany({ where: { id: testAutoRunId } });
    }
    if (testDocId) {
      await prisma.document.deleteMany({ where: { id: testDocId } });
    }
  });

  it("aggregates all 9 pipeline stages with real DB counts, latency, failure rates & logs", async () => {
    const snapshot = await getWorkflowTelemetry();

    expect(snapshot.stages).toHaveLength(9);
    expect(snapshot.stages.map((s) => s.id)).toEqual([
      "upload",
      "parse",
      "route",
      "summarise",
      "image_understand",
      "extract",
      "validate",
      "verify",
      "save",
    ]);

    const upload = snapshot.stages.find((s) => s.id === "upload")!;
    expect(upload.processedCount).toBeGreaterThanOrEqual(1);
    expect(upload.recentLogs.some((l) => l.documentId === testDocId)).toBe(true);

    const extract = snapshot.stages.find((s) => s.id === "extract")!;
    expect(extract.failedCount).toBeGreaterThanOrEqual(1);
    expect(extract.failureRatePct).toBeGreaterThan(0);
    expect(
      extract.recentLogs.some((l) => l.errorMessage?.includes("Simulated schema failure"))
    ).toBe(true);

    const verify = snapshot.stages.find((s) => s.id === "verify")!;
    expect(verify.processedCount).toBeGreaterThanOrEqual(2);
    expect(verify.succeededCount).toBeGreaterThanOrEqual(1);
    expect(verify.failedCount).toBeGreaterThanOrEqual(1);

    const save = snapshot.stages.find((s) => s.id === "save")!;
    expect(save.processedCount).toBeGreaterThanOrEqual(1);
    expect(save.avgLatencyMs).not.toBeNull();
  });

  it("exports a crisp vector SVG string containing all 9 pipeline nodes and live stats", async () => {
    const snapshot = await getWorkflowTelemetry();
    const svgLight = buildWorkflowSvgString(snapshot, undefined, { isDark: false });
    const svgDark = buildWorkflowSvgString(snapshot, undefined, { isDark: true });

    expect(svgLight).toContain("<svg");
    expect(svgLight).toContain("StudyLens — Live Document Processing Pipeline");
    expect(svgLight).toContain("Route Text/Vision");
    expect(svgLight).toContain("Save Folders/Sheets");
    expect(svgLight).toContain('marker-end="url(#arrow)"');
    expect(svgDark).toContain("#111415");
  });
});
