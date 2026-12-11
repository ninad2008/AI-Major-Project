import { Type, type Schema } from "@google/genai";
import { z } from "zod";

export const BUILT_IN_PROMPT_SLUGS = {
  DOCUMENT_SUMMARISATION: "document-summarisation",
  IMAGE_UNDERSTANDING: "image-understanding",
  INFORMATION_EXTRACTION: "information-extraction",
} as const;

export type BuiltInPromptSlug = (typeof BUILT_IN_PROMPT_SLUGS)[keyof typeof BUILT_IN_PROMPT_SLUGS];

export type PromptKindValue =
  "DOCUMENT_SUMMARISATION" | "IMAGE_UNDERSTANDING" | "INFORMATION_EXTRACTION" | "CUSTOM";

export const SourceReferenceZodSchema = z.object({
  location: z
    .string()
    .min(1)
    .describe(
      'Exact page, slide, section, or visual region (e.g. "Page 3", "Slide 7", "Top-right box", or "not found").'
    ),
  region: z
    .string()
    .min(1)
    .describe(
      'Specific sub-region, paragraph, table cell, or bounding hint (or "unclear" / "not found").'
    ),
  quote: z
    .string()
    .min(1)
    .describe('Verbatim source excerpt supporting this item (or "not found" / "unclear").'),
});

export type SourceReference = z.infer<typeof SourceReferenceZodSchema>;

export const SourceReferenceGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    location: {
      type: Type.STRING,
      description:
        'Page, slide, section, or visual region (e.g., "Page 4", "Slide 2", "not found").',
    },
    region: {
      type: Type.STRING,
      description:
        'Sub-region, paragraph, table row, or bounding area (or "unclear" / "not found").',
    },
    quote: {
      type: Type.STRING,
      description: 'Verbatim excerpt from the source (or "not found" / "unclear").',
    },
  },
  required: ["location", "region", "quote"],
};

export const ConfidenceScoreZodSchema = z.number().min(0).max(1);

export const GROUNDING_AND_HONESTY_RULES = [
  "STRICT FACTUAL GROUNDING RULES:",
  "1. NEVER invent, guess, extrapolate, or assume any fact, number, date, formula, name, or quote that is not directly observable in the provided source material.",
  '2. If requested information is absent from the source, explicitly mark that field or value as "not found" (or return an empty list and note it in the missing/notFound field where specified).',
  '3. If text, handwriting, symbols, or visual regions are blurry, cropped, shadowed, skewed, or partially illegible, explicitly mark them as "unclear" and explain why—never fabricate plausible text to fill gaps.',
  "4. Return ONLY strict, valid JSON matching the exact response schema. Do not include markdown code fences, commentary, or extra keys outside the schema.",
].join("\n");

export interface PromptDefinition<TOutput = unknown> {
  slug: BuiltInPromptSlug;
  name: string;
  description: string;
  kind: Exclude<PromptKindValue, "CUSTOM">;
  version: number;
  versionTag: string;
  temperature: number;
  changeNotes: string;
  systemInstruction: string;
  userPromptTemplate: string;
  responseSchema: Schema;
  zodSchema: z.ZodType<TOutput>;
  mockOutput: TOutput;
}

export function renderPromptTemplate(
  template: string,
  variables: Record<string, string | undefined>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const value = variables[key];
    return value !== undefined && value.trim().length > 0 ? value : "not provided";
  });
}
