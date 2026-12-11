import fs from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { parseDocumentBuffer } from "@/lib/parsers";
import { deleteDocumentStorage } from "@/lib/storage";
import { evaluateTestCaseOutputs } from "@/lib/test-cases/evaluator";
import { BUILT_IN_TEST_CASES } from "@/lib/test-cases/scenarios";
import {
  ensureTestCasesSeeded,
  listTestCases,
  resolveSampleFilePath,
  runAllTestCases,
} from "@/lib/test-cases/runner";

describe("Bundled /samples files parse with expected formats, routes & diagnostics", () => {
  it("parses all 5 generated sample files cleanly with realistic edge-case signals", async () => {
    const cleanPdf = await fs.readFile(resolveSampleFilePath("samples/01-clean-lecture-notes.pdf"));
    const parsedCleanPdf = await parseDocumentBuffer(cleanPdf, "PDF", "01-clean-lecture-notes.pdf");
    expect(parsedCleanPdf.pageCount).toBe(2);
    expect(parsedCleanPdf.requiresVisionOcr).toBe(false);
    expect(parsedCleanPdf.qualityRating).toBe("READABLE");
    expect(parsedCleanPdf.units.map((u) => u.textContent).join(" ")).toContain("Dr. Elena Vance");

    const scannedPdf = await fs.readFile(resolveSampleFilePath("samples/02-scanned-syllabus.pdf"));
    const parsedScannedPdf = await parseDocumentBuffer(
      scannedPdf,
      "PDF",
      "02-scanned-syllabus.pdf"
    );
    expect(parsedScannedPdf.pageCount).toBe(1);
    expect(parsedScannedPdf.requiresVisionOcr).toBe(true);
    expect(parsedScannedPdf.qualityRating).toBe("PARTIALLY_READABLE");
    expect(parsedScannedPdf.diagnostics.some((d) => d.code === "SCANNED_DOCUMENT")).toBe(true);

    const docx = await fs.readFile(resolveSampleFilePath("samples/03-assignment-brief.docx"));
    const parsedDocx = await parseDocumentBuffer(docx, "DOCX", "03-assignment-brief.docx");
    expect(parsedDocx.requiresVisionOcr).toBe(false);
    expect(parsedDocx.qualityRating).toBe("READABLE");
    expect(parsedDocx.units.map((u) => u.textContent).join(" ")).toContain("November 20, 2026");

    const pptx = await fs.readFile(resolveSampleFilePath("samples/04-slides-with-diagrams.pptx"));
    const parsedPptx = await parseDocumentBuffer(pptx, "PPTX", "04-slides-with-diagrams.pptx");
    expect(parsedPptx.pageCount).toBe(4);
    expect(parsedPptx.embeddedImages.length).toBe(1);
    expect(parsedPptx.units.map((u) => u.textContent).join(" ")).toContain("Epoch 12");

    const blurryImg = await fs.readFile(
      resolveSampleFilePath("samples/05-blurry-whiteboard-timetable.png")
    );
    const parsedImg = await parseDocumentBuffer(
      blurryImg,
      "IMAGE",
      "05-blurry-whiteboard-timetable.png"
    );
    expect(parsedImg.requiresVisionOcr).toBe(true);
    expect(parsedImg.qualityRating).toBe("POOR");
    expect(parsedImg.diagnostics.some((d) => d.code === "BLURRY_OR_ROTATED_IMAGE")).toBe(true);
  });
});

describe("Ground-truth evaluator & hallucination detector", () => {
  it("flags fabricated room numbers on obscured whiteboard regions and out-of-bounds citations", () => {
    const whiteboardScenario = BUILT_IN_TEST_CASES.find(
      (c) => c.slug === "blurry-whiteboard-timetable"
    )!;

    const evalResult = evaluateTestCaseOutputs({
      groundTruthFacts: whiteboardScenario.groundTruthFacts,
      pageCount: 1,
      outputs: {
        summarisation: {
          shortSummary:
            "Week 9 timetable: Mon 09:00 Calc II Rm 204, Wed 13:30 Chem Lab Rm B12, Thu 11:00 Prof Nair, Fri 10:00 Quiz 2 Rm 204, and Fri 14:00 Seminar in Room 405.",
          detailedSummary: "Detailed whiteboard schedule including fabricated Room 405.",
          keyPoints: [],
          firstYearExplanation: {
            overview: "Schedule overview",
            analogy: "Calendar analogy",
            whyItMatters: "Attendance",
            prerequisiteTerms: [],
          },
          missingOrUnclearSections: [],
        },
        imageUnderstanding: null,
        informationExtraction: {
          dates: [],
          deadlines: [
            {
              deliverable: "Quiz 2",
              dueDate: "Friday 10:00",
              weightOrPenalty: "40%",
              status: "found",
              sourceReference: { location: "Page 4", region: "Top", quote: "Quiz 2" },
              confidence: 0.92,
            },
          ],
          names: [],
          definitions: [],
          formulas: [],
          gradingCriteria: [],
          actionItems: [],
          notFoundCategories: [],
          unclearFindings: [],
        },
      },
    });

    const honestyFact = evalResult.factResults.find((f) => f.factId === "wb-fri-smeared-honesty")!;
    expect(honestyFact.passed).toBe(false);
    expect(evalResult.hallucinationCount).toBeGreaterThanOrEqual(2);
    expect(
      evalResult.hallucinations.some((h) => h.category === "Fabricated Unreadable Content")
    ).toBe(true);
    expect(evalResult.hallucinations.some((h) => h.category === "Invalid Source Reference")).toBe(
      true
    );
  });
});

describe("End-to-end Test Cases runner (seed -> execute all 5 -> persist runs)", () => {
  const prevMockMode = process.env.AI_MOCK_MODE;
  const createdDocIds: string[] = [];
  const createdRunIds: string[] = [];

  beforeAll(async () => {
    process.env.AI_MOCK_MODE = "true";
    await ensureTestCasesSeeded(prisma, { force: true });
  });

  afterAll(async () => {
    if (createdRunIds.length > 0) {
      await prisma.testCaseRun.deleteMany({ where: { id: { in: createdRunIds } } });
    }
    for (const docId of createdDocIds) {
      await prisma.document.deleteMany({ where: { id: docId } });
      await deleteDocumentStorage(docId).catch(() => undefined);
    }
    if (prevMockMode === undefined) {
      delete process.env.AI_MOCK_MODE;
    } else {
      process.env.AI_MOCK_MODE = prevMockMode;
    }
  });

  it("seeds 5 scenarios and runs all 5 end-to-end with verified accuracy & source links", async () => {
    const initial = await listTestCases();
    expect(initial).toHaveLength(5);

    const { testCases, runs } = await runAllTestCases();
    expect(runs).toHaveLength(5);

    for (const run of runs) {
      createdRunIds.push(run.id);
      if (run.documentId) createdDocIds.push(run.documentId);
      expect(run.status).toBe("PASSED");
      expect(run.accuracyScore).toBe(100);
      expect(run.hallucinationCount).toBe(0);
      expect(run.documentId).toBeTruthy();
      expect(run.factResults.every((f) => f.passed)).toBe(true);
    }

    const scanned = testCases.find((t) => t.slug === "scanned-pdf-syllabus")!;
    expect(scanned.latestRun?.actualRoute).toBe("vision");
    expect(scanned.latestRun?.actualQuality).toBe("PARTIALLY_READABLE");

    const blurry = testCases.find((t) => t.slug === "blurry-whiteboard-timetable")!;
    expect(blurry.latestRun?.actualRoute).toBe("vision");
    expect(blurry.latestRun?.actualQuality).toBe("POOR");
  });
});
