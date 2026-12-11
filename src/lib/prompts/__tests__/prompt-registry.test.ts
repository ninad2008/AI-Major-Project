import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { AiService } from "@/lib/ai/service";
import {
  BUILT_IN_PROMPTS,
  BUILT_IN_PROMPT_SLUGS,
  DOCUMENT_SUMMARISATION_PROMPT,
  DocumentSummarisationOutputSchema,
  IMAGE_UNDERSTANDING_PROMPT,
  ImageUnderstandingOutputSchema,
  INFORMATION_EXTRACTION_PROMPT,
  InformationExtractionOutputSchema,
  renderPromptTemplate,
} from "@/lib/prompts";
import {
  activatePromptVersion,
  createPromptVersion,
  ensureBuiltInPromptsSeeded,
  getPromptTemplateBySlug,
  listPromptTemplates,
} from "@/lib/prompts/registry";

describe("Built-in versioned prompt definitions", () => {
  it("defines all 3 distinct prompts with version numbers and strict anti-hallucination rules", () => {
    expect(BUILT_IN_PROMPTS).toHaveLength(3);

    const slugs = new Set(BUILT_IN_PROMPTS.map((p) => p.slug));
    expect(slugs).toEqual(
      new Set([
        BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
        BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
        BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
      ])
    );

    for (const prompt of BUILT_IN_PROMPTS) {
      expect(prompt.version).toBeGreaterThanOrEqual(1);
      expect(prompt.versionTag).toMatch(/^\d+\.\d+\.\d+$/);
      expect(prompt.systemInstruction).toMatch(/NEVER invent/i);
      expect(prompt.systemInstruction).toMatch(/not found/i);
      expect(prompt.systemInstruction).toMatch(/unclear/i);
      expect(prompt.systemInstruction).toMatch(/strict.*JSON/i);
      expect(prompt.zodSchema.safeParse(prompt.mockOutput).success).toBe(true);
    }
  });

  it("enforces strict Zod schemas for Document Summarisation, Image Understanding, and Information Extraction", () => {
    // Document Summarisation rejects missing firstYearExplanation
    const badSummary = DocumentSummarisationOutputSchema.safeParse({
      shortSummary: "Short",
      detailedSummary: "Detailed",
      keyPoints: [],
      missingOrUnclearSections: [],
    });
    expect(badSummary.success).toBe(false);

    // Image Understanding rejects invalid legibility enum
    const badImage = ImageUnderstandingOutputSchema.safeParse({
      imageDescription: "Photo of board",
      overallLegibility: "EXCELLENT",
      transcribedText: [],
      visualInterpretations: [],
      uncertainties: [],
    });
    expect(badImage.success).toBe(false);

    // Information Extraction rejects out-of-range confidence (> 1)
    const badExtract = InformationExtractionOutputSchema.safeParse({
      ...INFORMATION_EXTRACTION_PROMPT.mockOutput,
      deadlines: [
        {
          dueDate: "Oct 20",
          deliverable: "Essay",
          weightOrPenalty: "not found",
          status: "found",
          sourceReference: { location: "Page 1", region: "Schedule", quote: "Essay due Oct 20" },
          confidence: 1.5,
        },
      ],
    });
    expect(badExtract.success).toBe(false);
  });

  it("renders mustache placeholders cleanly with fallback for omitted values", () => {
    const rendered = renderPromptTemplate(
      "Title: {{documentTitle}} | Extra: {{additionalInstructions}}",
      { documentTitle: "Organic Chem Notes", additionalInstructions: "" }
    );
    expect(rendered).toBe("Title: Organic Chem Notes | Extra: not provided");
  });

  it("executes all 3 prompts cleanly through AiService in offline mock mode with Zod validation", async () => {
    const mockAi = new AiService({
      apiKey: "",
      defaultModel: "gemini-2.5-flash",
      mockMode: true,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 1,
      mockDelayMs: 0,
      logSink: () => {},
    });

    const summaryRes = await mockAi.generate({
      operation: "test_summary",
      systemInstruction: DOCUMENT_SUMMARISATION_PROMPT.systemInstruction,
      prompt: "Summarize this chapter.",
      responseSchema: DOCUMENT_SUMMARISATION_PROMPT.responseSchema,
      zodSchema: DOCUMENT_SUMMARISATION_PROMPT.zodSchema,
      mockResponse: DOCUMENT_SUMMARISATION_PROMPT.mockOutput,
    });
    expect(summaryRes.data.firstYearExplanation.overview.length).toBeGreaterThan(10);

    const imageRes = await mockAi.generate({
      operation: "test_image",
      systemInstruction: IMAGE_UNDERSTANDING_PROMPT.systemInstruction,
      prompt: "Describe and transcribe this image.",
      attachments: [
        { mimeType: "image/png", data: Buffer.from([0x89, 0x50, 0x4e, 0x47]), label: "board.png" },
      ],
      responseSchema: IMAGE_UNDERSTANDING_PROMPT.responseSchema,
      zodSchema: IMAGE_UNDERSTANDING_PROMPT.zodSchema,
      mockResponse: IMAGE_UNDERSTANDING_PROMPT.mockOutput,
    });
    expect(imageRes.metrics.routePath).toBe("vision");
    expect(imageRes.data.uncertainties.length).toBeGreaterThan(0);

    const extractRes = await mockAi.generate({
      operation: "test_extract",
      systemInstruction: INFORMATION_EXTRACTION_PROMPT.systemInstruction,
      prompt: "Extract structured dates, deadlines, and formulas.",
      responseSchema: INFORMATION_EXTRACTION_PROMPT.responseSchema,
      zodSchema: INFORMATION_EXTRACTION_PROMPT.zodSchema,
      mockResponse: INFORMATION_EXTRACTION_PROMPT.mockOutput,
    });
    expect(extractRes.data.formulas[0].sourceReference.location).toBe("Page 4");
    expect(extractRes.data.gradingCriteria[0].confidence).toBeGreaterThan(0);
  });
});

describe("Database-backed Prompt Registry versioning", () => {
  const createdVersionIds: string[] = [];

  afterAll(async () => {
    // Restore built-in active version to v1 and clean up test-created version rows
    if (createdVersionIds.length > 0) {
      await activatePromptVersion(BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION, 1).catch(() => {});
      await prisma.promptVersion.deleteMany({
        where: { id: { in: createdVersionIds } },
      });
    }
  });

  it("seeds all 3 built-in prompts into SQLite and supports creating & activating versions", async () => {
    await ensureBuiltInPromptsSeeded(prisma, { force: true });
    const all = await listPromptTemplates(prisma);

    const builtInSlugs = all.filter((t) => t.isBuiltIn).map((t) => t.slug);
    expect(builtInSlugs).toContain(BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION);
    expect(builtInSlugs).toContain(BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING);
    expect(builtInSlugs).toContain(BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION);

    // Create a new version (v2+) and confirm it becomes active
    const { createdVersion, template } = await createPromptVersion(
      BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
      {
        systemInstruction: `${DOCUMENT_SUMMARISATION_PROMPT.systemInstruction}\nTest revision note.`,
        userPromptTemplate: DOCUMENT_SUMMARISATION_PROMPT.userPromptTemplate,
        temperature: 0.1,
        changeNotes: "Unit test version bump",
        setActive: true,
      },
      prisma
    );
    createdVersionIds.push(createdVersion.id);

    expect(createdVersion.version).toBeGreaterThanOrEqual(2);
    expect(template.activeVersion).toBe(createdVersion.version);

    // Roll back activeVersion to v1 cleanly
    const rolledBack = await activatePromptVersion(
      BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
      1,
      prisma
    );
    expect(rolledBack.activeVersion).toBe(1);

    const fetched = await getPromptTemplateBySlug(
      BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
      1,
      prisma
    );
    expect(fetched.selectedVersion.version).toBe(1);
    expect(fetched.selectedVersion.versionTag).toBe("1.0.0");
  });
});
