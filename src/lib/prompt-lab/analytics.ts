import { BUILT_IN_PROMPT_SLUGS, type BuiltInPromptSlug } from "@/lib/prompts/types";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { ImageUnderstandingOutput } from "@/lib/prompts/image-understanding";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";

export interface CompletenessCheck {
  label: string;
  met: boolean;
  weight: number;
}

export interface CompletenessEvaluation {
  score: number;
  breakdown: CompletenessCheck[];
}

function isSubstantive(text?: string | null, minLen = 12): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (trimmed.length < minLen) return false;
  return !/^(not found|unclear|n\/a|none)$/i.test(trimmed);
}

export function computeCompletenessScore(
  slug: BuiltInPromptSlug,
  output: unknown
): CompletenessEvaluation {
  if (!output || typeof output !== "object") {
    return { score: 0, breakdown: [] };
  }

  if (slug === BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION) {
    const data = output as Partial<DocumentSummarisationOutput>;
    const keyPoints = Array.isArray(data.keyPoints) ? data.keyPoints : [];
    const citedKeyPoints = keyPoints.filter(
      (kp) =>
        isSubstantive(kp?.sourceReference?.quote, 6) &&
        isSubstantive(kp?.sourceReference?.location, 2)
    );
    const fy = data.firstYearExplanation;

    const breakdown: CompletenessCheck[] = [
      { label: "Short summary present", met: isSubstantive(data.shortSummary, 25), weight: 20 },
      { label: "Detailed summary depth", met: isSubstantive(data.detailedSummary, 60), weight: 20 },
      { label: "Key points extracted", met: keyPoints.length >= 1, weight: 15 },
      {
        label: "Verbatim source citations on key points",
        met: citedKeyPoints.length > 0 && citedKeyPoints.length === keyPoints.length,
        weight: 15,
      },
      {
        label: "First-year plain-language overview",
        met: isSubstantive(fy?.overview, 25),
        weight: 15,
      },
      {
        label: "Analogy & prerequisite terms",
        met:
          isSubstantive(fy?.analogy, 15) &&
          Array.isArray(fy?.prerequisiteTerms) &&
          fy.prerequisiteTerms.length >= 1,
        weight: 15,
      },
    ];

    const score = breakdown.reduce((acc, item) => acc + (item.met ? item.weight : 0), 0);
    return { score, breakdown };
  }

  if (slug === BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING) {
    const data = output as Partial<ImageUnderstandingOutput>;
    const transcriptions = Array.isArray(data.transcribedText) ? data.transcribedText : [];
    const visuals = Array.isArray(data.visualInterpretations) ? data.visualInterpretations : [];
    const uncertainties = Array.isArray(data.uncertainties) ? data.uncertainties : [];

    const breakdown: CompletenessCheck[] = [
      {
        label: "Objective image description",
        met: isSubstantive(data.imageDescription, 20),
        weight: 25,
      },
      {
        label: "Visible text transcription regions",
        met: transcriptions.length >= 1,
        weight: 25,
      },
      {
        label: "Diagrams / charts / tables interpreted",
        met: visuals.length >= 1,
        weight: 25,
      },
      {
        label: "Legibility rating & uncertainty transparency",
        met: Boolean(data.overallLegibility) && Array.isArray(uncertainties),
        weight: 25,
      },
    ];

    const score = breakdown.reduce((acc, item) => acc + (item.met ? item.weight : 0), 0);
    return { score, breakdown };
  }

  // INFORMATION_EXTRACTION
  const data = output as Partial<InformationExtractionOutput>;
  const categoryArrays = [
    data.dates ?? [],
    data.deadlines ?? [],
    data.names ?? [],
    data.definitions ?? [],
    data.formulas ?? [],
    data.gradingCriteria ?? [],
    data.actionItems ?? [],
  ];

  const populatedCategoryCount = categoryArrays.filter((arr) => arr.length > 0).length;
  const allItems = categoryArrays.flat();
  const itemsWithCitations = allItems.filter(
    (item) =>
      isSubstantive(item?.sourceReference?.location, 2) &&
      isSubstantive(item?.sourceReference?.quote, 5)
  );
  const itemsWithConfidence = allItems.filter(
    (item) => typeof item?.confidence === "number" && item.confidence >= 0 && item.confidence <= 1
  );
  const notFoundTracked = Array.isArray(data.notFoundCategories);

  const breakdown: CompletenessCheck[] = [
    {
      label: "At least 1 structured category extracted",
      met: populatedCategoryCount >= 1,
      weight: 25,
    },
    {
      label: "Multi-category breadth (3+ categories or explicit notFound list)",
      met:
        populatedCategoryCount >= 3 ||
        (notFoundTracked && (data.notFoundCategories?.length ?? 0) > 0),
      weight: 25,
    },
    {
      label: "Source references attached to every item",
      met: allItems.length > 0 ? itemsWithCitations.length === allItems.length : notFoundTracked,
      weight: 25,
    },
    {
      label: "Calibrated confidence scores on every item",
      met: allItems.length > 0 ? itemsWithConfidence.length === allItems.length : notFoundTracked,
      weight: 25,
    },
  ];

  const score = breakdown.reduce((acc, item) => acc + (item.met ? item.weight : 0), 0);
  return { score, breakdown };
}

export interface CapturedSignal {
  id: string;
  category: string;
  label: string;
  normalizedTokens: string[];
}

export interface CrossPromptDiffColumn {
  slug: BuiltInPromptSlug;
  totalSignals: number;
  uniqueSignals: CapturedSignal[];
  sharedSignals: CapturedSignal[];
}

export interface CrossPromptDiffResult {
  columns: Record<BuiltInPromptSlug, CrossPromptDiffColumn>;
  totalUniqueHighlights: number;
  totalSharedHighlights: number;
}

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "are",
  "was",
  "were",
  "have",
  "has",
  "into",
  "onto",
  "when",
  "where",
  "what",
  "which",
  "will",
  "your",
  "their",
  "about",
  "page",
  "slide",
  "not",
  "found",
  "unclear",
]);

function tokenize(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return Array.from(new Set(words));
}

function signalsOverlap(a: CapturedSignal, b: CapturedSignal): boolean {
  if (a.normalizedTokens.length === 0 || b.normalizedTokens.length === 0) return false;
  const setB = new Set(b.normalizedTokens);
  let overlap = 0;
  for (const token of a.normalizedTokens) {
    if (setB.has(token)) overlap += 1;
  }
  const minLen = Math.min(a.normalizedTokens.length, b.normalizedTokens.length);
  return overlap >= 2 || (minLen > 0 && overlap / minLen >= 0.5);
}

function extractSignalsForPrompt(slug: BuiltInPromptSlug, output: unknown): CapturedSignal[] {
  if (!output || typeof output !== "object") return [];
  const signals: CapturedSignal[] = [];

  const pushSignal = (category: string, text?: string) => {
    if (!isSubstantive(text, 6)) return;
    const clean = text!.trim();
    const tokens = tokenize(clean);
    if (tokens.length === 0) return;
    signals.push({
      id: `${slug}-${category}-${signals.length}`,
      category,
      label: clean.length > 120 ? `${clean.slice(0, 117)}…` : clean,
      normalizedTokens: tokens,
    });
  };

  if (slug === BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION) {
    const data = output as Partial<DocumentSummarisationOutput>;
    (data.keyPoints ?? []).forEach((kp) => pushSignal("Key Point", `${kp.title}: ${kp.detail}`));
    if (data.firstYearExplanation?.analogy) {
      pushSignal("Student Analogy", data.firstYearExplanation.analogy);
    }
    (data.firstYearExplanation?.prerequisiteTerms ?? []).forEach((t) =>
      pushSignal("Prerequisite Term", `${t.term}: ${t.plainDefinition}`)
    );
  } else if (slug === BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING) {
    const data = output as Partial<ImageUnderstandingOutput>;
    (data.transcribedText ?? []).forEach((t) => {
      if (t.legibility !== "not found") {
        pushSignal("OCR Transcript", `[${t.region}] ${t.text}`);
      }
    });
    (data.visualInterpretations ?? []).forEach((v) =>
      pushSignal(`Visual (${v.elementType})`, `${v.title}: ${v.interpretation}`)
    );
    (data.uncertainties ?? []).forEach((u) =>
      pushSignal("Visual Uncertainty", `[${u.region}] ${u.issue}`)
    );
  } else if (slug === BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION) {
    const data = output as Partial<InformationExtractionOutput>;
    (data.dates ?? []).forEach((d) => pushSignal("Date", `${d.dateText} — ${d.event}`));
    (data.deadlines ?? []).forEach((d) =>
      pushSignal("Deadline", `${d.deliverable} (${d.dueDate}, ${d.weightOrPenalty})`)
    );
    (data.names ?? []).forEach((n) => pushSignal("Name", `${n.name} (${n.roleOrContext})`));
    (data.definitions ?? []).forEach((d) => pushSignal("Definition", `${d.term}: ${d.definition}`));
    (data.formulas ?? []).forEach((f) => pushSignal("Formula", `${f.name}: ${f.expression}`));
    (data.gradingCriteria ?? []).forEach((g) =>
      pushSignal("Grading", `${g.component} (${g.weight}): ${g.description}`)
    );
    (data.actionItems ?? []).forEach((a) =>
      pushSignal("Action Item", `${a.action} (${a.dueReference})`)
    );
  }

  return signals;
}

/**
 * Computes what each of the 3 prompts uniquely captured that the other two missed,
 * alongside overlapping signals confirmed across multiple prompts.
 */
export function computeCrossPromptDiff(
  outputs: Partial<Record<BuiltInPromptSlug, unknown>>
): CrossPromptDiffResult {
  const slugs: BuiltInPromptSlug[] = [
    BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
    BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
    BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
  ];

  const signalsBySlug: Record<BuiltInPromptSlug, CapturedSignal[]> = {
    [BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION]: extractSignalsForPrompt(
      BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
      outputs[BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION]
    ),
    [BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING]: extractSignalsForPrompt(
      BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
      outputs[BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING]
    ),
    [BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION]: extractSignalsForPrompt(
      BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
      outputs[BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION]
    ),
  };

  const columns = {} as Record<BuiltInPromptSlug, CrossPromptDiffColumn>;
  let totalUniqueHighlights = 0;
  let totalSharedHighlights = 0;

  for (const slug of slugs) {
    const mine = signalsBySlug[slug];
    const others = slugs.filter((s) => s !== slug).flatMap((s) => signalsBySlug[s]);

    const uniqueSignals: CapturedSignal[] = [];
    const sharedSignals: CapturedSignal[] = [];

    for (const sig of mine) {
      const matchedInOther = others.some((otherSig) => signalsOverlap(sig, otherSig));
      if (matchedInOther) {
        sharedSignals.push(sig);
      } else {
        uniqueSignals.push(sig);
      }
    }

    totalUniqueHighlights += uniqueSignals.length;
    totalSharedHighlights += sharedSignals.length;

    columns[slug] = {
      slug,
      totalSignals: mine.length,
      uniqueSignals,
      sharedSignals,
    };
  }

  return {
    columns,
    totalUniqueHighlights,
    totalSharedHighlights,
  };
}
