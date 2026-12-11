export type DocumentQualityRating = "READABLE" | "PARTIALLY_READABLE" | "POOR";

export type DocumentDiagnosticCode =
  | "SCANNED_DOCUMENT"
  | "BLURRY_OR_ROTATED_IMAGE"
  | "PARTIALLY_EMPTY_DOCUMENT"
  | "MIXED_LANGUAGE_TEXT"
  | "PASSWORD_PROTECTED_PDF"
  | "CORRUPTED_FILE";

export type RecommendedNextStep = "reupload" | "retry_vision" | "edit_manual";

export interface DocumentDiagnostic {
  code: DocumentDiagnosticCode;
  severity: "warning" | "error";
  title: string;
  explanation: string;
  /** Explicitly communicates what the AI could read vs. could not read (never fabricates). */
  aiReadableScope: string;
  recommendedActions: RecommendedNextStep[];
  metadata?: Record<string, unknown>;
}

export const QUALITY_RATING_LABELS: Record<DocumentQualityRating, string> = {
  READABLE: "Readable",
  PARTIALLY_READABLE: "Partially readable",
  POOR: "Poor",
};

export const QUALITY_RATING_DESCRIPTIONS: Record<DocumentQualityRating, string> = {
  READABLE: "Clear digital text or high-resolution capture with no major readability warnings.",
  PARTIALLY_READABLE:
    "Some pages, scans, or languages require extra verification against the original source.",
  POOR: "Severe readability or file-integrity issue detected. Re-upload, use Vision mode, or edit manually.",
};

export class DocumentInputError extends Error {
  readonly code: "PASSWORD_PROTECTED_PDF" | "CORRUPTED_FILE";
  readonly qualityRating: DocumentQualityRating = "POOR";
  readonly diagnostic: DocumentDiagnostic;

  constructor(
    diagnostic: DocumentDiagnostic & { code: "PASSWORD_PROTECTED_PDF" | "CORRUPTED_FILE" }
  ) {
    super(diagnostic.explanation);
    this.name = "DocumentInputError";
    this.code = diagnostic.code;
    this.diagnostic = diagnostic;
  }
}

export function buildPasswordProtectedDiagnostic(filename: string): DocumentDiagnostic & {
  code: "PASSWORD_PROTECTED_PDF";
} {
  return {
    code: "PASSWORD_PROTECTED_PDF",
    severity: "error",
    title: "Password-protected PDF detected",
    explanation: `"${filename}" is encrypted and requires a password to open. StudyLens never bypasses PDF encryption or guesses hidden contents.`,
    aiReadableScope:
      "The AI could not read any pages from this PDF and generated no fabricated content.",
    recommendedActions: ["reupload", "edit_manual"],
  };
}

export function buildCorruptedFileDiagnostic(
  filename: string,
  formatLabel: string,
  technicalReason?: string
): DocumentDiagnostic & { code: "CORRUPTED_FILE" } {
  return {
    code: "CORRUPTED_FILE",
    severity: "error",
    title: `Corrupted or unreadable ${formatLabel} file`,
    explanation: `"${filename}" appears to be damaged, truncated, or structurally invalid${technicalReason ? ` (${technicalReason})` : ""}.`,
    aiReadableScope:
      "The AI could not parse this file reliably and did not fabricate summaries or extracted facts.",
    recommendedActions: ["reupload", "edit_manual"],
    ...(technicalReason ? { metadata: { technicalReason } } : {}),
  };
}

export interface MixedLanguageDetection {
  isMixed: boolean;
  detectedLabels: string[];
}

const SCRIPT_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: "Latin", regex: /\p{Script=Latin}/gu },
  { label: "Devanagari", regex: /\p{Script=Devanagari}/gu },
  { label: "Cyrillic", regex: /\p{Script=Cyrillic}/gu },
  { label: "Arabic", regex: /\p{Script=Arabic}/gu },
  {
    label: "CJK (Chinese/Japanese)",
    regex: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu,
  },
  { label: "Hangul (Korean)", regex: /\p{Script=Hangul}/gu },
  { label: "Greek", regex: /\p{Script=Greek}/gu },
  { label: "Hebrew", regex: /\p{Script=Hebrew}/gu },
  { label: "Thai", regex: /\p{Script=Thai}/gu },
];

const NON_ENGLISH_LATIN_MARKERS: { label: string; regex: RegExp }[] = [
  {
    label: "Spanish",
    regex:
      /\b(el|la|los|las|para|con|una|por|que|como|según|también|entre|sobre|evaluación|examen)\b/gi,
  },
  {
    label: "French",
    regex:
      /\b(le|la|les|des|une|pour|avec|dans|sont|être|selon|système|étude|étudiant|méthode)\b/gi,
  },
  {
    label: "German",
    regex:
      /\b(der|die|das|und|für|mit|eine|nicht|werden|über|prüfung|übung|beispiel|gleichung)\b/gi,
  },
];

const ENGLISH_MARKERS =
  /\b(the|and|for|with|that|this|from|are|was|were|have|which|between|during|chapter|section)\b/gi;

/**
 * Detects mixed-script or mixed-language academic documents (e.g., English + Devanagari,
 * English + CJK/Arabic/Cyrillic, or English mixed with Spanish/French/German paragraphs).
 */
export function detectMixedLanguageText(text: string): MixedLanguageDetection {
  const sample = text.trim();
  if (sample.length < 30) {
    return { isMixed: false, detectedLabels: [] };
  }

  // 1. Multi-script detection (ignoring isolated math symbols like single Greek alpha/delta)
  const significantScripts: string[] = [];
  for (const script of SCRIPT_PATTERNS) {
    const matches = sample.match(script.regex);
    const count = matches ? matches.length : 0;
    // Greek letters often appear in math/science formulas, so require a higher threshold for Greek
    const minChars = script.label === "Greek" ? 18 : 6;
    if (count >= minChars) {
      significantScripts.push(script.label);
    }
  }

  if (significantScripts.length >= 2) {
    return {
      isMixed: true,
      detectedLabels: significantScripts,
    };
  }

  // 2. Bilingual Latin-script detection (e.g., English + Spanish/French/German)
  const englishCount = sample.match(ENGLISH_MARKERS)?.length ?? 0;
  if (englishCount >= 3) {
    const detectedLatinLangs = ["English"];
    for (const lang of NON_ENGLISH_LATIN_MARKERS) {
      const count = sample.match(lang.regex)?.length ?? 0;
      if (count >= 4) {
        detectedLatinLangs.push(lang.label);
      }
    }
    if (detectedLatinLangs.length >= 2) {
      return {
        isMixed: true,
        detectedLabels: detectedLatinLangs,
      };
    }
  }

  return { isMixed: false, detectedLabels: significantScripts };
}

export function buildMixedLanguageDiagnostic(detectedLabels: string[]): DocumentDiagnostic {
  const joined = detectedLabels.join(" + ");
  return {
    code: "MIXED_LANGUAGE_TEXT",
    severity: "warning",
    title: `Mixed-language content detected (${joined})`,
    explanation: `This document combines multiple scripts or languages (${joined}). Terminology, diacritics, and cross-language definitions may require closer review.`,
    aiReadableScope:
      "The AI read the text and was instructed to preserve original terms verbatim and mark unclear translations rather than guessing.",
    recommendedActions: ["retry_vision", "edit_manual"],
    metadata: { detectedLabels },
  };
}

export function buildPartiallyEmptyDiagnostic(params: {
  unitWord: "page" | "slide" | "section";
  emptyIndices: number[];
  totalUnits: number;
  allEmpty: boolean;
}): DocumentDiagnostic {
  const { unitWord, emptyIndices, totalUnits, allEmpty } = params;
  const plural = emptyIndices.length === 1 ? unitWord : `${unitWord}s`;
  const listed =
    emptyIndices.length <= 6
      ? emptyIndices.join(", ")
      : `${emptyIndices.slice(0, 6).join(", ")} (+${emptyIndices.length - 6} more)`;

  if (allEmpty) {
    return {
      code: "PARTIALLY_EMPTY_DOCUMENT",
      severity: "error",
      title: `Empty document — no readable ${unitWord}s found`,
      explanation: `None of the ${totalUnits} ${totalUnits === 1 ? unitWord : `${unitWord}s`} contained extractable text or visual content.`,
      aiReadableScope:
        'The AI could not extract meaningful content and will mark missing fields as "not found" instead of inventing information.',
      recommendedActions: ["reupload", "retry_vision", "edit_manual"],
      metadata: { emptyIndices, totalUnits, allEmpty: true },
    };
  }

  return {
    code: "PARTIALLY_EMPTY_DOCUMENT",
    severity: "warning",
    title: `Partially empty document (${emptyIndices.length} of ${totalUnits} ${plural} blank)`,
    explanation: `${emptyIndices.length === 1 ? capitalize(unitWord) : capitalize(`${unitWord}s`)} ${listed} had little or no readable content.`,
    aiReadableScope: `The AI extracted insights only from the ${totalUnits - emptyIndices.length} populated ${unitWord}s and will not fabricate content for blank ${unitWord}s.`,
    recommendedActions: ["retry_vision", "edit_manual", "reupload"],
    metadata: { emptyIndices, totalUnits, allEmpty: false },
  };
}

export function buildScannedDocumentDiagnostic(params: {
  pageCount: number;
  averageCharsPerPage: number;
  lowTextPageCount: number;
}): DocumentDiagnostic {
  const { pageCount, averageCharsPerPage, lowTextPageCount } = params;
  return {
    code: "SCANNED_DOCUMENT",
    severity: "warning",
    title: "Scanned or image-based document detected",
    explanation: `Detected minimal selectable text (${averageCharsPerPage} chars/page average; ${lowTextPageCount} of ${pageCount} pages appear scanned).`,
    aiReadableScope:
      'Routed automatically to the Gemini Vision/OCR path. Printed text and major headings are typically readable, while faint handwriting, small subscripts, or skewed margins may be marked "unclear".',
    recommendedActions: ["retry_vision", "edit_manual", "reupload"],
    metadata: { pageCount, averageCharsPerPage, lowTextPageCount },
  };
}

export function buildBlurryOrRotatedImageDiagnostic(params: {
  isLowResOrBlurry: boolean;
  rotationDegrees: number;
  width?: number;
  height?: number;
}): DocumentDiagnostic {
  const reasons: string[] = [];
  if (params.isLowResOrBlurry) {
    reasons.push(
      params.width && params.height
        ? `low resolution (${params.width}×${params.height}px) or heavy blur/compression`
        : "low visual clarity or heavy compression"
    );
  }
  if (params.rotationDegrees !== 0) {
    reasons.push(`rotated orientation (${params.rotationDegrees}° EXIF rotation)`);
  }

  const severe = params.isLowResOrBlurry;

  return {
    code: "BLURRY_OR_ROTATED_IMAGE",
    severity: severe ? "error" : "warning",
    title:
      params.isLowResOrBlurry && params.rotationDegrees !== 0
        ? "Blurry & rotated image detected"
        : params.isLowResOrBlurry
          ? "Low-resolution or blurry image detected"
          : `Rotated image detected (${params.rotationDegrees}°)`,
    explanation: `Detected ${reasons.join(" and ")}. Small print, equations, or dense tables may lose accuracy.`,
    aiReadableScope:
      'The Vision model reads large headings and clear regions, and explicitly flags unreadable text as "unclear" in Image Insights instead of guessing. Use the Rotate & Enhance Scan controls in the viewer to inspect manually.',
    recommendedActions: ["reupload", "retry_vision", "edit_manual"],
    metadata: params,
  };
}

export function computeQualityRating(
  diagnostics: DocumentDiagnostic[],
  isSevereScanOrLowRes = false
): DocumentQualityRating {
  if (diagnostics.length === 0) {
    return "READABLE";
  }

  const hasError = diagnostics.some(
    (d) =>
      d.severity === "error" || d.code === "PASSWORD_PROTECTED_PDF" || d.code === "CORRUPTED_FILE"
  );
  if (hasError || isSevereScanOrLowRes) {
    return "POOR";
  }

  return "PARTIALLY_READABLE";
}

export function parseDiagnosticsJson(raw: string | null | undefined): DocumentDiagnostic[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DocumentDiagnostic[]) : [];
  } catch {
    return [];
  }
}

export function buildDiagnosticPromptGuardrail(diagnostics: DocumentDiagnostic[]): string {
  if (diagnostics.length === 0) return "None";
  return diagnostics
    .map(
      (d) =>
        `[${d.code}] ${d.title}: ${d.explanation} Do NOT fabricate missing or unreadable text; mark gaps explicitly as "not found" or "unclear".`
    )
    .join(" | ");
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
