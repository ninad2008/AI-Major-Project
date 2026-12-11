import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DocumentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { computeCompletenessScore, computeCrossPromptDiff } from "@/lib/prompt-lab/analytics";
import {
  compareAssistantsOnDocument,
  ensureBuiltInAssistantsSeeded,
  listAssistantProfiles,
} from "@/lib/prompt-lab/assistants";
import {
  BUILT_IN_PROMPT_SLUGS,
  DOCUMENT_SUMMARISATION_PROMPT,
  IMAGE_UNDERSTANDING_PROMPT,
  INFORMATION_EXTRACTION_PROMPT,
} from "@/lib/prompts";
import { ensureBuiltInPromptsSeeded } from "@/lib/prompts/registry";

describe("Prompt Lab analytics & completeness scoring", () => {
  it("scores complete outputs for all three prompts at 100 and penalizes empty outputs", () => {
    const sumFull = computeCompletenessScore(
      BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
      DOCUMENT_SUMMARISATION_PROMPT.mockOutput
    );
    expect(sumFull.score).toBe(100);
    expect(sumFull.breakdown.every((b) => b.met)).toBe(true);

    const sumEmpty = computeCompletenessScore(BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION, {
      shortSummary: "not found",
      detailedSummary: "unclear",
      keyPoints: [],
      firstYearExplanation: {
        overview: "",
        analogy: "",
        prerequisiteTerms: [],
      },
    });
    expect(sumEmpty.score).toBe(0);
    expect(sumEmpty.breakdown.filter((b) => !b.met).length).toBeGreaterThanOrEqual(5);

    const imgFull = computeCompletenessScore(
      BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
      IMAGE_UNDERSTANDING_PROMPT.mockOutput
    );
    expect(imgFull.score).toBe(100);

    const imgEmpty = computeCompletenessScore(BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING, {
      imageDescription: "unclear",
      transcribedText: [],
      visualInterpretations: [],
    });
    expect(imgEmpty.score).toBeLessThanOrEqual(25);

    const extFull = computeCompletenessScore(
      BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
      INFORMATION_EXTRACTION_PROMPT.mockOutput
    );
    expect(extFull.score).toBe(100);

    const extNull = computeCompletenessScore(BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION, null);
    expect(extNull.score).toBe(0);
  });

  it("identifies unique captures per prompt alongside shared overlapping signals", () => {
    const diff = computeCrossPromptDiff({
      [BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION]: {
        keyPoints: [
          {
            title: "Midterm Exam Date",
            detail: "The Calculus midterm exam takes place on October 18 in Hall B.",
            sourceReference: { location: "Page 1", quote: "Midterm exam October 18 Hall B" },
          },
          {
            title: "Conceptual Overview",
            detail: "Riemann sums approximate definite integrals using thin rectangular strips.",
            sourceReference: { location: "Page 2", quote: "Riemann sums approximate" },
          },
        ],
        firstYearExplanation: {
          overview: "Calculus studies continuous change.",
          analogy:
            "Think of slicing a curved loaf of bread into paper-thin slices to measure total volume.",
          prerequisiteTerms: [],
        },
      },
      [BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING]: {
        transcribedText: [
          {
            region: "Whiteboard top",
            text: "Midterm Exam October 18 Hall B",
            legibility: "clear",
          },
        ],
        visualInterpretations: [
          {
            elementType: "diagram",
            title: "Phase Portrait Vector Field",
            interpretation:
              "Arrows spiral inward toward a stable equilibrium attractor at the origin.",
            keyValues: ["origin (0,0)"],
          },
        ],
        uncertainties: [],
      },
      [BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION]: {
        dates: [
          {
            dateText: "October 18",
            event: "Calculus Midterm Exam in Hall B",
            sourceReference: { location: "Page 1", quote: "Midterm exam October 18 Hall B" },
            confidence: 0.96,
          },
        ],
        deadlines: [],
        names: [],
        definitions: [],
        formulas: [],
        gradingCriteria: [
          {
            component: "Laboratory Portfolio",
            weight: "35%",
            description: "Weekly Jupyter notebook submissions graded on reproducibility.",
            sourceReference: { location: "Page 3", quote: "Laboratory Portfolio 35%" },
            confidence: 0.92,
          },
        ],
        actionItems: [],
      },
    });

    const sumCol = diff.columns[BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION];
    const imgCol = diff.columns[BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING];
    const extCol = diff.columns[BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION];

    // All three captured the October 18 Midterm Exam in Hall B -> shared signal
    expect(sumCol.sharedSignals.some((s) => s.label.includes("October 18"))).toBe(true);
    expect(imgCol.sharedSignals.some((s) => s.label.includes("October 18"))).toBe(true);
    expect(extCol.sharedSignals.some((s) => s.label.includes("October 18"))).toBe(true);

    // Each prompt uniquely captured something the other two missed
    expect(sumCol.uniqueSignals.some((s) => s.category === "Student Analogy")).toBe(true);
    expect(imgCol.uniqueSignals.some((s) => s.label.includes("Phase Portrait"))).toBe(true);
    expect(extCol.uniqueSignals.some((s) => s.label.includes("Laboratory Portfolio"))).toBe(true);
    expect(diff.totalUniqueHighlights).toBeGreaterThanOrEqual(3);
    expect(diff.totalSharedHighlights).toBeGreaterThanOrEqual(3);
  });
});

describe("Prompt Lab DB persistence & Compare AI Assistants", () => {
  const prevMockMode = process.env.AI_MOCK_MODE;
  let testDocId = "";
  let createdRunId = "";
  let customAssistantId = "";

  beforeAll(async () => {
    process.env.AI_MOCK_MODE = "true";
    await ensureBuiltInPromptsSeeded();
    await ensureBuiltInAssistantsSeeded(prisma, { force: true });

    const doc = await prisma.document.create({
      data: {
        title: "Prompt Lab Integration Fixture",
        originalFilename: "prompt-lab-fixture.pdf",
        type: DocumentType.PDF,
        mimeType: "application/pdf",
        sizeBytes: 2048,
        storagePath: "uploads/test-prompt-lab-fixture.pdf",
        pageCount: 1,
        status: "READY",
        sourceUnits: {
          create: [
            {
              unitIndex: 1,
              unitLabel: "Page 1",
              textContent:
                "CS201 Algorithms Syllabus. Final project due December 12 (30% of grade). Big-O notation measures asymptotic upper bounds.",
            },
          ],
        },
      },
    });
    testDocId = doc.id;
  });

  afterAll(async () => {
    if (createdRunId) {
      await prisma.promptLabRun.deleteMany({ where: { id: createdRunId } });
    }
    if (customAssistantId) {
      await prisma.assistantProfile.deleteMany({ where: { id: customAssistantId } });
    }
    if (testDocId) {
      await prisma.document.deleteMany({ where: { id: testDocId } });
    }
    if (prevMockMode === undefined) {
      delete process.env.AI_MOCK_MODE;
    } else {
      process.env.AI_MOCK_MODE = prevMockMode;
    }
  });

  it("seeds built-in assistant profiles and persists PromptLabRun with user ratings", async () => {
    const profiles = await listAssistantProfiles();
    expect(profiles.length).toBeGreaterThanOrEqual(3);
    expect(profiles.some((p) => p.modelId === "gemini-2.5-flash")).toBe(true);
    expect(profiles.some((p) => p.modelId === "gemini-2.5-pro")).toBe(true);
    expect(profiles.every((p) => p.envKeyConfigured === true)).toBe(true);

    const run = await prisma.promptLabRun.create({
      data: {
        documentId: testDocId,
        promptSlug: BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
        promptVersion: 1,
        promptVersionTag: "1.0.0",
        modelId: "gemini-2.5-flash",
        providerName: "Gemini",
        mode: "mock",
        routePath: "text",
        outputJson: JSON.stringify(DOCUMENT_SUMMARISATION_PROMPT.mockOutput),
        latencyMs: 145,
        promptTokens: 310,
        outputTokens: 240,
        totalTokens: 550,
        completenessScore: 100,
      },
    });
    createdRunId = run.id;

    const rated = await prisma.promptLabRun.update({
      where: { id: run.id },
      data: { userRating: 5 },
    });
    expect(rated.userRating).toBe(5);
    expect(rated.completenessScore).toBe(100);
  });

  it("compares multiple configured assistants on the same document in mock mode", async () => {
    const custom = await prisma.assistantProfile.create({
      data: {
        name: "Test OpenAI Comparator",
        provider: "openai-compatible",
        modelId: "test-gpt-4o-mini-lab",
        enabled: true,
        isBuiltIn: false,
        supportsVision: false,
        supportsJsonSchema: true,
        contextWindowLabel: "128k tokens",
        strengths: "Fast structured JSON test comparator",
        limitations: "Text-only in this test profile",
        apiKeyEnvVar: "OPENAI_API_KEY",
      },
    });
    customAssistantId = custom.id;

    const profiles = await listAssistantProfiles();
    const flash = profiles.find((p) => p.modelId === "gemini-2.5-flash");
    const pro = profiles.find((p) => p.modelId === "gemini-2.5-pro");
    expect(flash).toBeDefined();
    expect(pro).toBeDefined();

    const rows = await compareAssistantsOnDocument({
      documentId: testDocId,
      promptSlug: BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
      assistantIds: [flash!.id, pro!.id, custom.id],
    });

    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.status).toBe("ok");
      expect(row.completenessScore).toBeGreaterThanOrEqual(75);
      expect(row.latencyMs).toBeGreaterThan(0);
      expect(row.totalTokens).toBeGreaterThan(0);
      expect(row.output).not.toBeNull();
    }

    const flashRow = rows.find((r) => r.modelId === "gemini-2.5-flash")!;
    const proRow = rows.find((r) => r.modelId === "gemini-2.5-pro")!;
    expect(proRow.latencyMs).toBeGreaterThan(flashRow.latencyMs);
  });
});
