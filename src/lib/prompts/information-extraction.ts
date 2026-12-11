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

export const INFORMATION_EXTRACTION_VERSION = 1;
export const INFORMATION_EXTRACTION_VERSION_TAG = "1.0.0";

const ExtractionItemStatusZod = z.enum(["found", "unclear"]);

export const InformationExtractionOutputSchema = z.object({
  dates: z.array(
    z.object({
      dateText: z.string().min(1),
      event: z.string().min(1),
      status: ExtractionItemStatusZod,
      sourceReference: SourceReferenceZodSchema,
      confidence: ConfidenceScoreZodSchema,
    })
  ),
  deadlines: z.array(
    z.object({
      dueDate: z.string().min(1),
      deliverable: z.string().min(1),
      weightOrPenalty: z.string().min(1),
      status: ExtractionItemStatusZod,
      sourceReference: SourceReferenceZodSchema,
      confidence: ConfidenceScoreZodSchema,
    })
  ),
  names: z.array(
    z.object({
      name: z.string().min(1),
      roleOrContext: z.string().min(1),
      status: ExtractionItemStatusZod,
      sourceReference: SourceReferenceZodSchema,
      confidence: ConfidenceScoreZodSchema,
    })
  ),
  definitions: z.array(
    z.object({
      term: z.string().min(1),
      definition: z.string().min(1),
      status: ExtractionItemStatusZod,
      sourceReference: SourceReferenceZodSchema,
      confidence: ConfidenceScoreZodSchema,
    })
  ),
  formulas: z.array(
    z.object({
      name: z.string().min(1),
      expression: z.string().min(1),
      variables: z.string().min(1),
      status: ExtractionItemStatusZod,
      sourceReference: SourceReferenceZodSchema,
      confidence: ConfidenceScoreZodSchema,
    })
  ),
  gradingCriteria: z.array(
    z.object({
      component: z.string().min(1),
      weight: z.string().min(1),
      description: z.string().min(1),
      status: ExtractionItemStatusZod,
      sourceReference: SourceReferenceZodSchema,
      confidence: ConfidenceScoreZodSchema,
    })
  ),
  actionItems: z.array(
    z.object({
      action: z.string().min(1),
      ownerOrAudience: z.string().min(1),
      dueReference: z.string().min(1),
      status: ExtractionItemStatusZod,
      sourceReference: SourceReferenceZodSchema,
      confidence: ConfidenceScoreZodSchema,
    })
  ),
  notFoundCategories: z
    .array(
      z.enum([
        "dates",
        "deadlines",
        "names",
        "definitions",
        "formulas",
        "gradingCriteria",
        "actionItems",
      ])
    )
    .describe(
      "Categories with no supporting evidence in the source (explicitly marked as not found)."
    ),
  unclearFindings: z
    .array(z.string().min(1))
    .describe('Any unreadable, partial, or ambiguous items marked "unclear".'),
});

export type InformationExtractionOutput = z.infer<typeof InformationExtractionOutputSchema>;

function makeItemSchema(extraProperties: Record<string, Schema>, requiredExtra: string[]): Schema {
  return {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        ...extraProperties,
        status: {
          type: Type.STRING,
          enum: ["found", "unclear"],
        },
        sourceReference: SourceReferenceGeminiSchema,
        confidence: {
          type: Type.NUMBER,
          description: "Calibrated confidence score between 0.0 and 1.0.",
        },
      },
      required: [...requiredExtra, "status", "sourceReference", "confidence"],
    },
  };
}

export const InformationExtractionGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    dates: makeItemSchema(
      {
        dateText: { type: Type.STRING },
        event: { type: Type.STRING },
      },
      ["dateText", "event"]
    ),
    deadlines: makeItemSchema(
      {
        dueDate: { type: Type.STRING },
        deliverable: { type: Type.STRING },
        weightOrPenalty: {
          type: Type.STRING,
          description: 'Grade weight or late penalty if stated, otherwise "not found".',
        },
      },
      ["dueDate", "deliverable", "weightOrPenalty"]
    ),
    names: makeItemSchema(
      {
        name: { type: Type.STRING },
        roleOrContext: { type: Type.STRING },
      },
      ["name", "roleOrContext"]
    ),
    definitions: makeItemSchema(
      {
        term: { type: Type.STRING },
        definition: { type: Type.STRING },
      },
      ["term", "definition"]
    ),
    formulas: makeItemSchema(
      {
        name: { type: Type.STRING },
        expression: { type: Type.STRING },
        variables: {
          type: Type.STRING,
          description: 'Variable meanings stated in source, or "not found".',
        },
      },
      ["name", "expression", "variables"]
    ),
    gradingCriteria: makeItemSchema(
      {
        component: { type: Type.STRING },
        weight: { type: Type.STRING },
        description: { type: Type.STRING },
      },
      ["component", "weight", "description"]
    ),
    actionItems: makeItemSchema(
      {
        action: { type: Type.STRING },
        ownerOrAudience: { type: Type.STRING },
        dueReference: {
          type: Type.STRING,
          description: 'Due date or timing mentioned in source, or "not found".',
        },
      },
      ["action", "ownerOrAudience", "dueReference"]
    ),
    notFoundCategories: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
        enum: [
          "dates",
          "deadlines",
          "names",
          "definitions",
          "formulas",
          "gradingCriteria",
          "actionItems",
        ],
      },
    },
    unclearFindings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    "dates",
    "deadlines",
    "names",
    "definitions",
    "formulas",
    "gradingCriteria",
    "actionItems",
    "notFoundCategories",
    "unclearFindings",
  ],
};

export const INFORMATION_EXTRACTION_PROMPT: PromptDefinition<InformationExtractionOutput> = {
  slug: BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
  name: "Information Extraction",
  description:
    "Extracts structured academic records—dates, deadlines, names, definitions, formulas, grading criteria, and action items—each paired with a source reference and confidence score.",
  kind: "INFORMATION_EXTRACTION",
  version: INFORMATION_EXTRACTION_VERSION,
  versionTag: INFORMATION_EXTRACTION_VERSION_TAG,
  temperature: 0.1,
  changeNotes:
    "Initial v1.0.0 release covering all 7 academic extraction categories with source references and confidence scores.",
  systemInstruction: [
    "You are StudyLens Extractor, a high-precision academic information extraction engine.",
    "Extract ONLY explicitly stated facts into seven structured categories:",
    "1. dates: Lecture dates, exam dates, historical dates, or milestone dates mentioned in the source.",
    "2. deadlines: Assignment due dates, submission cutoffs, deliverables, and late policies/weights.",
    "3. names: Instructors, authors, researchers, historical figures, or institutions named in the source.",
    "4. definitions: Formal academic terms and definitions defined or explained in the source.",
    "5. formulas: Mathematical, chemical, physical, or statistical formulas along with variable meanings.",
    "6. gradingCriteria: Course grade breakdowns, rubric components, point values, and percentages.",
    "7. actionItems: Explicit tasks, readings, lab preparations, or submission steps students must complete.",
    "",
    "REQUIRED METADATA PER ITEM:",
    "- sourceReference: Must identify the exact page, slide, section, or visual region (location, region) and a verbatim quote.",
    "- confidence: A calibrated float from 0.0 to 1.0 reflecting text/OCR clarity and unambiguous extraction.",
    '- status: "found" when clearly legible, or "unclear" when partially obscured/ambiguous.',
    "",
    GROUNDING_AND_HONESTY_RULES,
    "- If a category has NO evidence in the source, leave its array empty ([]) AND include that category name in notFoundCategories (never fabricate entries).",
    '- For optional subfields like weightOrPenalty, variables, or dueReference that are absent in the source, set them explicitly to "not found".',
  ].join("\n"),
  userPromptTemplate: [
    "Document Title: {{documentTitle}}",
    "Additional Extraction Instructions: {{additionalInstructions}}",
    "",
    "Extract structured academic facts strictly from the source below (and any attached pages/images) and return valid JSON matching the Information Extraction schema.",
    "",
    "--- SOURCE MATERIAL ---",
    "{{sourceContent}}",
  ].join("\n"),
  responseSchema: InformationExtractionGeminiSchema,
  zodSchema: InformationExtractionOutputSchema,
  mockOutput: {
    dates: [
      {
        dateText: "October 18",
        event: "Midterm Examination (Chapters 1–5)",
        status: "found",
        sourceReference: {
          location: "Page 1",
          region: "Course Schedule table",
          quote: "Midterm Examination covering Chapters 1–5 will be held on October 18.",
        },
        confidence: 0.96,
      },
    ],
    deadlines: [
      {
        dueDate: "Fridays at 11:59 PM",
        deliverable: "Weekly Problem Set submission",
        weightOrPenalty: "10% deduction per late day",
        status: "found",
        sourceReference: {
          location: "Page 2",
          region: "Submission Policy",
          quote: "Weekly problem sets are due Fridays at 11:59 PM (-10% per day late).",
        },
        confidence: 0.94,
      },
    ],
    names: [
      {
        name: "Prof. Elena Vasquez",
        roleOrContext: "Course Instructor (BIO 204)",
        status: "found",
        sourceReference: {
          location: "Page 1",
          region: "Header",
          quote: "Instructor: Prof. Elena Vasquez",
        },
        confidence: 0.98,
      },
    ],
    definitions: [
      {
        term: "Km (Michaelis Constant)",
        definition: "The substrate concentration at which reaction velocity equals half of Vmax.",
        status: "found",
        sourceReference: {
          location: "Page 4",
          region: "Key Terms",
          quote: "Km is defined as the substrate concentration at which v = Vmax / 2.",
        },
        confidence: 0.95,
      },
    ],
    formulas: [
      {
        name: "Michaelis–Menten Equation",
        expression: "v = (Vmax * [S]) / (Km + [S])",
        variables:
          "v = reaction velocity, Vmax = maximum velocity, [S] = substrate concentration, Km = Michaelis constant",
        status: "found",
        sourceReference: {
          location: "Page 4",
          region: "Equation 2",
          quote: "v = (Vmax · [S]) / (Km + [S])",
        },
        confidence: 0.97,
      },
    ],
    gradingCriteria: [
      {
        component: "Midterm & Final Exams",
        weight: "60%",
        description: "25% Midterm Exam + 35% Cumulative Final Exam",
        status: "found",
        sourceReference: {
          location: "Page 2",
          region: "Grading Breakdown",
          quote: "Midterm 25%, Final 35%, Lab Reports 25%, Problem Sets 15%.",
        },
        confidence: 0.95,
      },
    ],
    actionItems: [
      {
        action: "Complete Lab Safety Quiz before attending the first wet lab session",
        ownerOrAudience: "All enrolled students",
        dueReference: "Before Week 2 lab",
        status: "found",
        sourceReference: {
          location: "Page 3",
          region: "Lab Requirements",
          quote: "All students must pass the Lab Safety Quiz before Week 2 lab.",
        },
        confidence: 0.93,
      },
    ],
    notFoundCategories: [],
    unclearFindings: [],
  },
};
