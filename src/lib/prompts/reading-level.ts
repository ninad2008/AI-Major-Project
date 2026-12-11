import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { GROUNDING_AND_HONESTY_RULES } from "@/lib/prompts/types";

export type ReadingLevel = "simple" | "standard" | "detailed";

export const READING_LEVEL_LABELS: Record<ReadingLevel, string> = {
  simple: "Simple",
  standard: "Standard",
  detailed: "Detailed",
};

export const READING_LEVEL_DESCRIPTIONS: Record<ReadingLevel, string> = {
  simple: "First-year friendly, plain English, zero jargon",
  standard: "Course-level clarity with key academic terminology",
  detailed: "Exam-ready depth, mechanisms, nuances & edge cases",
};

export const ReadingLevelExplanationZodSchema = z.object({
  level: z.enum(["simple", "standard", "detailed"]),
  overview: z.string().min(1),
  analogy: z.string().min(1),
  whyItMatters: z.string().min(1),
  prerequisiteTerms: z.array(
    z.object({
      term: z.string().min(1),
      plainDefinition: z.string().min(1),
    })
  ),
  studyTips: z.array(z.string().min(1)),
});

export type ReadingLevelExplanation = z.infer<typeof ReadingLevelExplanationZodSchema>;

export const ReadingLevelExplanationGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    level: {
      type: Type.STRING,
      enum: ["simple", "standard", "detailed"],
    },
    overview: {
      type: Type.STRING,
      description: "Main explanation calibrated strictly to the requested reading level.",
    },
    analogy: {
      type: Type.STRING,
      description: 'Concrete real-world analogy grounded in the source concept, or "not found".',
    },
    whyItMatters: {
      type: Type.STRING,
      description: "Why this material matters for exams, labs, or broader coursework.",
    },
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
    studyTips: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["level", "overview", "analogy", "whyItMatters", "prerequisiteTerms", "studyTips"],
};

export function buildReadingLevelSystemPrompt(level: ReadingLevel): string {
  const levelGuide =
    level === "simple"
      ? 'LEVEL = SIMPLE ("Explain like I\'m a first-year student"): Use short sentences, everyday vocabulary, and intuitive step-by-step cause-and-effect framing. Immediately translate any unavoidable technical word into plain language.'
      : level === "standard"
        ? "LEVEL = STANDARD (Undergraduate coursework): Balance crisp readability with accurate domain terminology. Clearly connect definitions, principles, and examples stated in the source."
        : "LEVEL = DETAILED (Exam-ready mastery): Provide thorough mechanism-level depth, boundary conditions, quantitative relationships, contrasts, and subtle caveats strictly grounded in the source.";

  return [
    "You are StudyLens, an academic tutor generating a tailored explanation strictly from a student's uploaded source document.",
    levelGuide,
    "",
    GROUNDING_AND_HONESTY_RULES,
    `Set "level" to "${level}".`,
  ].join("\n");
}

export function buildMockReadingLevelExplanation(
  level: ReadingLevel,
  documentTitle: string
): ReadingLevelExplanation {
  if (level === "simple") {
    return {
      level: "simple",
      overview: `In plain English, "${documentTitle}" walks through how a core system responds when key inputs change. Start by picturing the starting ingredients, follow what happens in the middle step, and notice where the process reaches its natural limit.`,
      analogy:
        "Think of a campus coffee shop during a rush: adding more customers speeds up how many coffees go out per minute until every barista is busy—after that, a longer line cannot raise the top speed.",
      whyItMatters:
        "Mastering the basic intuition first makes formulas, graphs, and exam questions feel logical instead of random memorization.",
      prerequisiteTerms: [
        {
          term: "Baseline Rate",
          plainDefinition: "How fast the process runs under normal starting conditions.",
        },
        {
          term: "Saturation Point",
          plainDefinition: "The ceiling where adding more input no longer increases output speed.",
        },
      ],
      studyTips: [
        "Explain the core mechanism out loud in two sentences without looking at your notes.",
        "Sketch the main relationship curve from memory and label both axes.",
      ],
    };
  }

  if (level === "standard") {
    return {
      level: "standard",
      overview: `"${documentTitle}" establishes the governing relationship between primary variables, defining key parameters and contrasting distinct operating regimes observed under standard academic assumptions.`,
      analogy:
        "Like a bottlenecked production line where throughput scales proportionally with demand at low load but asymptotically approaches fixed machine capacity at high load.",
      whyItMatters:
        "Coursework problem sets and midterms typically test whether you can predict parameter shifts when external conditions or constraints change.",
      prerequisiteTerms: [
        {
          term: "Equilibrium Condition",
          plainDefinition:
            "State in which opposing rates balance so net macroscopic change is zero.",
        },
        {
          term: "Sensitivity Parameter",
          plainDefinition:
            "Constant quantifying how strongly system output reacts to a unit input shift.",
        },
      ],
      studyTips: [
        "Create a two-column comparison table contrasting each case discussed in the source.",
        "Verify every definition and equation directly against the cited pages before practicing problems.",
      ],
    };
  }

  return {
    level: "detailed",
    overview: `At an exam-ready level, "${documentTitle}" details the mechanistic pathway, governing equations, and limiting assumptions that separate first-order linear behavior from zero-order saturation regimes. Pay close attention to which constants remain invariant versus which apparent parameters shift under perturbations.`,
    analogy:
      "Analogous to a multi-stage transport network with finite catalytic nodes: steady-state flux obeys hyperbolic saturation unless cooperative interactions introduce sigmoidal nonlinearity.",
    whyItMatters:
      "High-scoring exam responses distinguish between reversible and irreversible effects, cite exact boundary assumptions, and correctly interpret linearized diagnostic plots.",
    prerequisiteTerms: [
      {
        term: "Steady-State Approximation",
        plainDefinition:
          "Assumption that intermediate concentration remains approximately constant over the measurement window (d[Intermediate]/dt ≈ 0).",
      },
      {
        term: "Apparent Parameter Shift",
        plainDefinition:
          "Effective change in an observed constant caused by an interfering factor without altering intrinsic capacity.",
      },
    ],
    studyTips: [
      "Derive the limiting behavior at both very small and very large input concentrations.",
      "Double-check any low-confidence or flagged citations against the original PDF/slide before final review.",
    ],
  };
}
