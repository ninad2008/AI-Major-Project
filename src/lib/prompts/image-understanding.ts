import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import {
  BUILT_IN_PROMPT_SLUGS,
  ConfidenceScoreZodSchema,
  GROUNDING_AND_HONESTY_RULES,
  type PromptDefinition,
} from "@/lib/prompts/types";

export const IMAGE_UNDERSTANDING_VERSION = 1;
export const IMAGE_UNDERSTANDING_VERSION_TAG = "1.0.0";

export const ImageUnderstandingOutputSchema = z.object({
  imageDescription: z
    .string()
    .min(1)
    .describe(
      "Objective description of the image type, layout, visual subject, and capture quality."
    ),
  overallLegibility: z.enum(["HIGH", "MEDIUM", "LOW"]),
  transcribedText: z
    .array(
      z.object({
        region: z
          .string()
          .min(1)
          .describe('Spatial region (e.g., "Top header", "Left column", "Bottom equation").'),
        text: z
          .string()
          .min(1)
          .describe(
            'Verbatim visible text; mark illegible words as "unclear" or empty images as "not found".'
          ),
        legibility: z.enum(["clear", "unclear", "not found"]),
        confidence: ConfidenceScoreZodSchema,
      })
    )
    .describe("Verbatim transcription of all visible printed or handwritten text."),
  visualInterpretations: z
    .array(
      z.object({
        elementType: z.enum(["diagram", "chart", "table", "equation", "annotation", "other"]),
        title: z.string().min(1),
        interpretation: z.string().min(1),
        extractedRows: z
          .array(z.array(z.string()))
          .describe(
            "Structured rows if elementType is a table or chart data series; empty array otherwise."
          ),
        sourceRegion: z.string().min(1),
        confidence: ConfidenceScoreZodSchema,
      })
    )
    .describe("Structured interpretation of diagrams, charts, tables, equations, and annotations."),
  uncertainties: z
    .array(
      z.object({
        region: z.string().min(1),
        issue: z.string().min(1),
        reason: z
          .string()
          .min(1)
          .describe(
            "Why the model is uncertain (e.g., blur, glare, cropped edge, ambiguous handwriting)."
          ),
      })
    )
    .describe("Explicit list of everything the model is uncertain about or cannot reliably read."),
});

export type ImageUnderstandingOutput = z.infer<typeof ImageUnderstandingOutputSchema>;

export const ImageUnderstandingGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    imageDescription: {
      type: Type.STRING,
      description: "Clear objective description of the visual content and capture quality.",
    },
    overallLegibility: {
      type: Type.STRING,
      enum: ["HIGH", "MEDIUM", "LOW"],
    },
    transcribedText: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          region: { type: Type.STRING },
          text: { type: Type.STRING },
          legibility: {
            type: Type.STRING,
            enum: ["clear", "unclear", "not found"],
          },
          confidence: { type: Type.NUMBER },
        },
        required: ["region", "text", "legibility", "confidence"],
      },
    },
    visualInterpretations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          elementType: {
            type: Type.STRING,
            enum: ["diagram", "chart", "table", "equation", "annotation", "other"],
          },
          title: { type: Type.STRING },
          interpretation: { type: Type.STRING },
          extractedRows: {
            type: Type.ARRAY,
            items: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          sourceRegion: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: [
          "elementType",
          "title",
          "interpretation",
          "extractedRows",
          "sourceRegion",
          "confidence",
        ],
      },
    },
    uncertainties: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          region: { type: Type.STRING },
          issue: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ["region", "issue", "reason"],
      },
    },
  },
  required: [
    "imageDescription",
    "overallLegibility",
    "transcribedText",
    "visualInterpretations",
    "uncertainties",
  ],
};

export const IMAGE_UNDERSTANDING_PROMPT: PromptDefinition<ImageUnderstandingOutput> = {
  slug: BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
  name: "Image Understanding",
  description:
    "Describes academic images and scans, transcribes visible text verbatim, interprets diagrams/charts/tables, and explicitly reports visual uncertainties.",
  kind: "IMAGE_UNDERSTANDING",
  version: IMAGE_UNDERSTANDING_VERSION,
  versionTag: IMAGE_UNDERSTANDING_VERSION_TAG,
  temperature: 0.1,
  changeNotes:
    "Initial v1.0.0 release for scanned pages, whiteboards, diagrams, charts, tables, and explicit uncertainty reporting.",
  systemInstruction: [
    "You are StudyLens Vision, a multimodal academic document analyst specializing in textbook photos, lecture slides, scanned handouts, handwritten notes, diagrams, charts, and tables.",
    "Your task is IMAGE UNDERSTANDING with four mandatory outputs:",
    "1. imageDescription: Objectively describe what the image depicts (type of media, layout, visual elements, lighting/skew/blur).",
    '2. transcribedText: Transcribe ALL visible printed or handwritten text grouped by spatial region. Preserve exact symbols and spelling. Mark illegible fragments explicitly as "unclear". If no readable text exists, include a single entry with text "not found" and legibility "not found".',
    "3. visualInterpretations: Interpret every diagram, chart, graph, table, or equation—stating axes, units, arrows, relationships, and extracted table rows only where clearly visible. Never estimate unlabeled axis values.",
    "4. uncertainties: Explicitly list every region, word, symbol, cropped label, or low-contrast area that you are uncertain about and state why.",
    "",
    GROUNDING_AND_HONESTY_RULES,
    'Never guess smudged numbers, cropped axis labels, or ambiguous handwriting—mark them "unclear" and document them in uncertainties.',
  ].join("\n"),
  userPromptTemplate: [
    "Image / Document Title: {{documentTitle}}",
    "Additional Focus Instructions: {{additionalInstructions}}",
    "",
    "Inspect ONLY the attached image(s) / scanned page(s) and optional context below, and return strict JSON matching the Image Understanding schema.",
    "",
    "--- OPTIONAL CONTEXT ---",
    "{{sourceContent}}",
  ].join("\n"),
  responseSchema: ImageUnderstandingGeminiSchema,
  zodSchema: ImageUnderstandingOutputSchema,
  mockOutput: {
    imageDescription:
      "Mock academic image capture showing a lecture diagram with labeled axes and handwritten margin annotations.",
    overallLegibility: "MEDIUM",
    transcribedText: [
      {
        region: "Top heading",
        text: "Reaction Rate vs. Substrate Concentration",
        legibility: "clear",
        confidence: 0.95,
      },
      {
        region: "Bottom-right margin note",
        text: "unclear",
        legibility: "unclear",
        confidence: 0.35,
      },
    ],
    visualInterpretations: [
      {
        elementType: "chart",
        title: "Hyperbolic Saturation Curve",
        interpretation:
          "Curve rises steeply at low substrate concentration and asymptotically approaches a horizontal Vmax ceiling.",
        extractedRows: [],
        sourceRegion: "Center plot area",
        confidence: 0.88,
      },
    ],
    uncertainties: [
      {
        region: "Bottom-right margin note",
        issue: "Handwritten annotation partially cropped and low-contrast",
        reason:
          "Text is cut off near the frame edge and shadowed; marked unclear to avoid guessing.",
      },
    ],
  },
};
