export type TestCaseCategory =
  "CLEAN_PDF" | "SCANNED_PDF" | "DOCX_BRIEF" | "PPTX_DIAGRAMS" | "BLURRY_IMAGE";

export interface GroundTruthFact {
  id: string;
  category:
    | "Metadata"
    | "Formula"
    | "Definition"
    | "Deadline"
    | "Grading"
    | "Visual / Chart"
    | "Action Item"
    | "Schedule"
    | "Anti-Hallucination";
  label: string;
  expectedValue: string;
  /** At least one term/phrase from each group must appear in AI outputs (case-insensitive). */
  requiredGroups: string[][];
  sourceLocation: string;
  /** When true, the AI must mark this item unclear/not found instead of fabricating a value. */
  mustFlagUnclear?: boolean;
  /** Regex patterns (case-insensitive) that indicate hallucinated fabrication if matched. */
  forbiddenPatterns?: string[];
}

export interface FactEvaluationResult {
  factId: string;
  category: GroundTruthFact["category"];
  label: string;
  expectedValue: string;
  sourceLocation: string;
  passed: boolean;
  mustFlagUnclear: boolean;
  matchedExcerpt: string | null;
  reason: string;
}

export interface HallucinationFlag {
  id: string;
  severity: "HIGH" | "MEDIUM";
  category: string;
  claim: string;
  reason: string;
  sourceLocation?: string;
}

export interface TestCaseRunDTO {
  id: string;
  testCaseId: string;
  documentId: string | null;
  status: "PASSED" | "PARTIAL" | "FAILED" | "ERROR";
  mode: "live" | "mock";
  actualRoute: string;
  actualQuality: string | null;
  accuracyScore: number;
  passedFacts: number;
  totalFacts: number;
  hallucinationCount: number;
  latencyMs: number;
  totalTokens: number;
  factResults: FactEvaluationResult[];
  hallucinations: HallucinationFlag[];
  errorMessage: string | null;
  createdAt: string;
}

export interface TestCaseDTO {
  id: string;
  slug: string;
  orderIndex: number;
  title: string;
  category: TestCaseCategory;
  description: string;
  sampleFilename: string;
  samplePath: string;
  mimeType: string;
  expectedRoute: "text" | "vision";
  expectedQuality: "READABLE" | "PARTIALLY_READABLE" | "POOR";
  groundTruthFacts: GroundTruthFact[];
  latestRun: TestCaseRunDTO | null;
  runCount: number;
}
