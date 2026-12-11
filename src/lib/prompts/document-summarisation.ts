import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import {
  BUILT_IN_PROMPT_SLUGS,
  ConfidenceScoreZodSchema,
  GROUNDING_AND_HONESTY_RULES,
  SourceReferenceGeminiSchema,
  SourceReferenceZodSchema,
  type PromptDefinition,
} from "@/lib/prompts/types";

export const DOCUMENT_SUMMARISATION_VERSION = 1;
export const DOCUMENT_SUMMARISATION_VERSION_TAG = "1.0.0";

export const DocumentSummarisationOutputSchema = z.object({
  shortSummary: z
    .string()
    .min(1)
    .describe(
      '2–3 crisp sentences summarizing the core thesis/purpose, or "not found" / "unclear".'
    ),
  detailedSummary: z
    .string()
    .min(1)
    .describe(
      "Comprehensive structured synthesis of the source's main arguments, methods, and conclusions."
    ),
  keyPoints: z
    .array(
      z.object({
        title: z.string().min(1),
        detail: z.string().min(1),
        sourceReference: SourceReferenceZodSchema,
        confidence: ConfidenceScoreZodSchema,
      })
    )
    .describe("Ordered list of essential study takeaways, each grounded with a verbatim citation."),
  firstYearExplanation: z.object({
    overview: z
      .string()
      .min(1)
      .describe("Explain-like-I'm-a-first-year-student plain-language walkthrough without jargon."),
    analogy: z
      .string()
      .min(1)
      .describe('Intuitive real-world analogy illustrating the core concept (or "not found").'),
    whyItMatters: z
      .string()
      .min(1)
      .describe("Why this topic matters in coursework or exams based on the source."),
    prerequisiteTerms: z.array(
      z.object({
        term: z.string().min(1),
        plainDefinition: z.string().min(1),
      })
    ),
  }),
  missingOrUnclearSections: z
    .array(z.string().min(1))
    .describe(
      'Explicit list of unreadable, truncated, or missing parts marked "not found" or "unclear".'
    ),
});

export type DocumentSummarisationOutput = z.infer<typeof DocumentSummarisationOutputSchema>;

export const DocumentSummarisationGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    shortSummary: {
      type: Type.STRING,
      description: '2–3 sentence executive summary, or "not found" / "unclear".',
    },
    detailedSummary: {
      type: Type.STRING,
      description: "Thorough academic synthesis grounded strictly in the provided source.",
    },
    keyPoints: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          detail: { type: Type.STRING },
          sourceReference: SourceReferenceGeminiSchema,
          confidence: {
            type: Type.NUMBER,
            description: "Confidence score from 0.0 to 1.0 based on source clarity.",
          },
        },
        required: ["title", "detail", "sourceReference", "confidence"],
      },
    },
    firstYearExplanation: {
      type: Type.OBJECT,
      properties: {
        overview: {
          type: Type.STRING,
          description:
            "Explain like I'm a first-year university student in clear, approachable prose.",
        },
        analogy: { type: Type.STRING },
        whyItMatters: { type: Type.STRING },
        prerequisiteTerms: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              term: { type: Type.STRING },
              plainDefinition: { type: Type.STRING },
            },
            required: ["term", "plainDefinition"],
          },
        },
      },
      required: ["overview", "analogy", "whyItMatters", "prerequisiteTerms"],
    },
    missingOrUnclearSections: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    "shortSummary",
    "detailedSummary",
    "keyPoints",
    "firstYearExplanation",
    "missingOrUnclearSections",
  ],
};

export const DOCUMENT_SUMMARISATION_PROMPT: PromptDefinition<DocumentSummarisationOutput> = {
  slug: BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
  name: "Document Summarisation",
  description:
    "Generates a concise short summary, a comprehensive detailed summary, source-cited key points, and an approachable first-year student explanation.",
  kind: "DOCUMENT_SUMMARISATION",
  version: DOCUMENT_SUMMARISATION_VERSION,
  versionTag: DOCUMENT_SUMMARISATION_VERSION_TAG,
  temperature: 0.2,
  changeNotes:
    "Initial v1.0.0 release with short/detailed summaries, cited key points, and first-year explanation.",
  systemInstruction: [
    "You are StudyLens, an academic study assistant helping university students understand dense course documents accurately.",
    "Your task is DOCUMENT SUMMARISATION across four required layers:",
    "1. shortSummary: 2–3 clear sentences capturing the central purpose and findings.",
    "2. detailedSummary: A well-organized, accurate academic synthesis preserving nuances, mechanisms, and conclusions strictly from the source.",
    "3. keyPoints: Prioritized high-value study points, each anchored to a verbatim sourceReference (location, region, quote) and a calibrated confidence score (0.0–1.0).",
    '4. firstYearExplanation: An "explain like I\'m a first-year student" breakdown that translates complex concepts into clear everyday language, provides an intuitive analogy (explicitly grounded in how the source concept works), explains why it matters, and defines technical terms encountered in the source.',
    "",
    GROUNDING_AND_HONESTY_RULES,
    'If a section cannot be read or is absent, write "not found" or "unclear" and record it in missingOrUnclearSections.',
  ].join("\n"),
  userPromptTemplate: [
    "Document Title: {{documentTitle}}",
    "Additional Focus Instructions: {{additionalInstructions}}",
    "",
    "Analyze ONLY the source material provided below (and any attached pages/images) and return strict JSON following the Document Summarisation schema.",
    "",
    "--- SOURCE MATERIAL ---",
    "{{sourceContent}}",
  ].join("\n"),
  responseSchema: DocumentSummarisationGeminiSchema,
  zodSchema: DocumentSummarisationOutputSchema,
  mockOutput: {
    shortSummary:
      "This academic document introduces core mechanisms and governing relationships for the topic, emphasizing how measurable inputs drive system behavior under standard assumptions.",
    detailedSummary:
      "In offline mock mode, StudyLens demonstrates the full Document Summarisation structure. The source outlines foundational principles, contrasts primary cases, and highlights quantitative boundaries relevant for coursework and exam preparation. Connect a live GEMINI_API_KEY and set AI_MOCK_MODE=false to summarize your uploaded document directly.",
    keyPoints: [
      {
        title: "Core Mechanism Grounded in Source",
        detail:
          "Primary principles are linked directly to verbatim excerpts so students can audit every claim before memorizing it.",
        sourceReference: {
          location: "Page 1",
          region: "Opening section",
          quote: "Exact source quote verified from uploaded document (offline mock mode).",
        },
        confidence: 0.92,
      },
    ],
    firstYearExplanation: {
      overview:
        "Think of this topic as a cause-and-effect system: when you change one input condition, the outcome responds predictably until the system reaches its maximum capacity.",
      analogy:
        "Like checkout lanes at a busy campus cafe—adding more students increases served orders until every cashier is full, after which service rate plateaus.",
      whyItMatters:
        "Understanding the core trade-offs lets you reason through exam problems instead of memorizing isolated facts.",
      prerequisiteTerms: [
        {
          term: "Baseline Assumption",
          plainDefinition:
            "A simplifying condition held constant so the core relationship can be measured cleanly.",
        },
      ],
    },
    missingOrUnclearSections: ["not found"],
  },
};
