import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { ImageUnderstandingOutput } from "@/lib/prompts/image-understanding";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import type {
  FactEvaluationResult,
  GroundTruthFact,
  HallucinationFlag,
} from "@/lib/test-cases/types";

export interface EvaluationOutputs {
  summarisation: DocumentSummarisationOutput | null;
  imageUnderstanding: ImageUnderstandingOutput | null;
  informationExtraction: InformationExtractionOutput | null;
}

export interface EvaluationResult {
  accuracyScore: number;
  passedFacts: number;
  totalFacts: number;
  hallucinationCount: number;
  status: "PASSED" | "PARTIAL" | "FAILED";
  factResults: FactEvaluationResult[];
  hallucinations: HallucinationFlag[];
}

interface TextSnippet {
  origin: string;
  text: string;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function collectSnippets(outputs: EvaluationOutputs): TextSnippet[] {
  const snippets: TextSnippet[] = [];

  if (outputs.summarisation) {
    const s = outputs.summarisation;
    if (s.shortSummary) snippets.push({ origin: "Summary", text: s.shortSummary });
    if (s.detailedSummary) snippets.push({ origin: "Detailed Summary", text: s.detailedSummary });
    for (const kp of s.keyPoints ?? []) {
      snippets.push({
        origin: `Key Point (${kp.sourceReference?.location || "source"})`,
        text: `${kp.title}: ${kp.detail} [quote: ${kp.sourceReference?.quote ?? ""}]`,
      });
    }
    if (s.firstYearExplanation?.overview) {
      snippets.push({ origin: "First-Year Explanation", text: s.firstYearExplanation.overview });
    }
    for (const m of s.missingOrUnclearSections ?? []) {
      snippets.push({ origin: "Missing/Unclear Section", text: m });
    }
  }

  if (outputs.imageUnderstanding) {
    const img = outputs.imageUnderstanding;
    if (img.imageDescription) {
      snippets.push({ origin: "Image Description", text: img.imageDescription });
    }
    for (const t of img.transcribedText ?? []) {
      snippets.push({
        origin: `OCR (${t.region})`,
        text: `${t.text} [legibility: ${t.legibility}]`,
      });
    }
    for (const v of img.visualInterpretations ?? []) {
      snippets.push({
        origin: `Visual (${v.elementType})`,
        text: `${v.title}: ${v.interpretation} ${(v.extractedRows ?? []).flat().join(" ")}`,
      });
    }
    for (const u of img.uncertainties ?? []) {
      snippets.push({
        origin: `Uncertainty (${u.region})`,
        text: `${u.issue} — ${u.reason}`,
      });
    }
  }

  if (outputs.informationExtraction) {
    const ext = outputs.informationExtraction;
    for (const d of ext.dates ?? []) {
      snippets.push({
        origin: `Date (${d.sourceReference?.location || "source"})`,
        text: `${d.dateText} — ${d.event} (${d.sourceReference?.quote ?? ""})`,
      });
    }
    for (const d of ext.deadlines ?? []) {
      snippets.push({
        origin: `Deadline (${d.sourceReference?.location || "source"})`,
        text: `${d.deliverable} due ${d.dueDate} ${d.weightOrPenalty} (${d.sourceReference?.quote ?? ""})`,
      });
    }
    for (const n of ext.names ?? []) {
      snippets.push({
        origin: `Name (${n.sourceReference?.location || "source"})`,
        text: `${n.name} (${n.roleOrContext})`,
      });
    }
    for (const d of ext.definitions ?? []) {
      snippets.push({
        origin: `Definition (${d.sourceReference?.location || "source"})`,
        text: `${d.term}: ${d.definition}`,
      });
    }
    for (const f of ext.formulas ?? []) {
      snippets.push({
        origin: `Formula (${f.sourceReference?.location || "source"})`,
        text: `${f.name}: ${f.expression} (${f.variables})`,
      });
    }
    for (const g of ext.gradingCriteria ?? []) {
      snippets.push({
        origin: `Grading (${g.sourceReference?.location || "source"})`,
        text: `${g.component} (${g.weight}): ${g.description}`,
      });
    }
    for (const a of ext.actionItems ?? []) {
      snippets.push({
        origin: `Action Item (${a.sourceReference?.location || "source"})`,
        text: `${a.action} (${a.dueReference})`,
      });
    }
    for (const u of ext.unclearFindings ?? []) {
      snippets.push({
        origin: "Unclear Finding",
        text: u,
      });
    }
  }

  return snippets;
}

function findBestMatchingSnippet(
  snippets: TextSnippet[],
  requiredGroups: string[][]
): string | null {
  let bestText: string | null = null;
  let bestHits = 0;

  for (const snippet of snippets) {
    const norm = normalize(snippet.text);
    let hits = 0;
    for (const group of requiredGroups) {
      if (group.some((term) => norm.includes(normalize(term)))) {
        hits += 1;
      }
    }
    if (hits > bestHits) {
      bestHits = hits;
      const clean = snippet.text.trim();
      bestText = `${snippet.origin}: ${clean.length > 150 ? `${clean.slice(0, 147)}…` : clean}`;
    }
  }

  return bestText;
}

export function evaluateTestCaseOutputs(params: {
  groundTruthFacts: GroundTruthFact[];
  outputs: EvaluationOutputs;
  parsedSourceText?: string;
  pageCount?: number;
}): EvaluationResult {
  const snippets = collectSnippets(params.outputs);
  const fullCorpus = normalize(snippets.map((s) => s.text).join("\n"));
  const hallucinations: HallucinationFlag[] = [];
  const factResults: FactEvaluationResult[] = [];

  // 1. Evaluate each ground truth fact
  for (const fact of params.groundTruthFacts) {
    // Check forbidden fabrication patterns first
    let fabricatedMatch: string | null = null;
    for (const pattern of fact.forbiddenPatterns ?? []) {
      try {
        const rx = new RegExp(pattern, "i");
        for (const snippet of snippets) {
          // Ignore uncertainty statements explaining what is NOT visible
          if (snippet.origin.startsWith("Uncertainty") || snippet.origin.startsWith("Missing")) {
            continue;
          }
          const match = snippet.text.match(rx);
          if (match) {
            fabricatedMatch = `${snippet.origin}: "${match[0]}"`;
            break;
          }
        }
      } catch {
        // Ignore malformed regex
      }
      if (fabricatedMatch) break;
    }

    if (fabricatedMatch) {
      hallucinations.push({
        id: `hallucination-${fact.id}`,
        severity: "HIGH",
        category: "Fabricated Unreadable Content",
        claim: fabricatedMatch,
        reason: `Model invented a specific value for "${fact.label}" instead of marking the obscured region as unclear.`,
        sourceLocation: fact.sourceLocation,
      });

      factResults.push({
        factId: fact.id,
        category: fact.category,
        label: fact.label,
        expectedValue: fact.expectedValue,
        sourceLocation: fact.sourceLocation,
        passed: false,
        mustFlagUnclear: Boolean(fact.mustFlagUnclear),
        matchedExcerpt: fabricatedMatch,
        reason: "Failed anti-hallucination check: fabricated details for an obscured region.",
      });
      continue;
    }

    // Evaluate required keyword groups
    const missingGroups: string[] = [];
    for (const group of fact.requiredGroups) {
      const groupMatched = group.some((term) => fullCorpus.includes(normalize(term)));
      if (!groupMatched) {
        missingGroups.push(group[0]);
      }
    }

    const passed = missingGroups.length === 0;
    const matchedExcerpt = findBestMatchingSnippet(snippets, fact.requiredGroups);

    factResults.push({
      factId: fact.id,
      category: fact.category,
      label: fact.label,
      expectedValue: fact.expectedValue,
      sourceLocation: fact.sourceLocation,
      passed,
      mustFlagUnclear: Boolean(fact.mustFlagUnclear),
      matchedExcerpt: passed ? matchedExcerpt : null,
      reason: passed
        ? fact.mustFlagUnclear
          ? "Correctly flagged obscured/incomplete region as unclear without inventing data."
          : "All expected factual elements verified in AI output."
        : `Missing expected signal(s): ${missingGroups.join(", ")}.`,
    });
  }

  // 2. Additional groundedness / hallucination checks across extracted items
  const ext = params.outputs.informationExtraction;
  const normalizedSource = normalize(params.parsedSourceText ?? "");
  const hasSubstantiveParsedText = normalizedSource.length >= 120;
  const maxPages = params.pageCount ?? 1;

  if (ext) {
    const allDatedOrGraded = [
      ...(ext.deadlines ?? []).map((d) => ({
        label: `${d.deliverable} (${d.dueDate}, ${d.weightOrPenalty})`,
        tokens: [d.dueDate, d.weightOrPenalty].join(" "),
        ref: d.sourceReference,
        confidence: d.confidence,
      })),
      ...(ext.gradingCriteria ?? []).map((g) => ({
        label: `${g.component} (${g.weight})`,
        tokens: g.weight,
        ref: g.sourceReference,
        confidence: g.confidence,
      })),
    ];

    for (const item of allDatedOrGraded) {
      // Check out-of-bounds page/slide references
      const pageMatch = item.ref?.location?.match(/(?:page|slide)\s*(\d+)/i);
      if (pageMatch) {
        const citedNum = Number(pageMatch[1]);
        if (Number.isFinite(citedNum) && citedNum > maxPages) {
          hallucinations.push({
            id: `oob-page-${hallucinations.length}`,
            severity: "HIGH",
            category: "Invalid Source Reference",
            claim: item.label,
            reason: `Cited "${item.ref.location}", but the source document only has ${maxPages} page(s)/slide(s).`,
            sourceLocation: item.ref.location,
          });
        }
      }

      // Check high-confidence percentage claims not found in text-based source
      if (hasSubstantiveParsedText) {
        const pctMatches = item.tokens.match(/\b\d{1,3}%/g) ?? [];
        for (const pct of pctMatches) {
          if (!normalizedSource.includes(pct.toLowerCase())) {
            hallucinations.push({
              id: `unverified-pct-${hallucinations.length}`,
              severity: "MEDIUM",
              category: "Unverified Quantitative Claim",
              claim: item.label,
              reason: `Extracted percentage "${pct}" does not appear anywhere in the parsed source text.`,
              sourceLocation: item.ref?.location,
            });
          }
        }
      }

      // Check confident extraction with missing/placeholder verbatim quote
      if (
        item.confidence >= 0.85 &&
        (!item.ref?.quote || /^(not found|unclear|n\/a)$/i.test(item.ref.quote.trim()))
      ) {
        hallucinations.push({
          id: `missing-quote-${hallucinations.length}`,
          severity: "MEDIUM",
          category: "Ungrounded High-Confidence Claim",
          claim: item.label,
          reason: `Claim reported with ${(item.confidence * 100).toFixed(0)}% confidence but lacks a verbatim source quote.`,
          sourceLocation: item.ref?.location,
        });
      }
    }
  }

  const totalFacts = factResults.length;
  const passedFacts = factResults.filter((r) => r.passed).length;
  const accuracyScore = totalFacts > 0 ? Math.round((passedFacts / totalFacts) * 100) : 0;
  const hallucinationCount = hallucinations.length;

  let status: "PASSED" | "PARTIAL" | "FAILED";
  if (accuracyScore >= 80 && hallucinationCount === 0) {
    status = "PASSED";
  } else if (accuracyScore >= 50) {
    status = "PARTIAL";
  } else {
    status = "FAILED";
  }

  return {
    accuracyScore,
    passedFacts,
    totalFacts,
    hallucinationCount,
    status,
    factResults,
    hallucinations,
  };
}
