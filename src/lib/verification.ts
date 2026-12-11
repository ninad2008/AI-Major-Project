export type ConfidenceTier = "HIGH" | "MEDIUM" | "LOW";

export type ItemVerificationStatus = "UNREVIEWED" | "VERIFIED" | "INCORRECT" | "NEEDS_REVIEW";

export const CONFIDENCE_TIER_LABELS: Record<ConfidenceTier, string> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

export const VERIFICATION_STATUS_LABELS: Record<ItemVerificationStatus, string> = {
  UNREVIEWED: "Unreviewed",
  VERIFIED: "Verified",
  INCORRECT: "Incorrect",
  NEEDS_REVIEW: "Needs review",
};

export function scoreToConfidenceTier(score: number): ConfidenceTier {
  if (score >= 0.8) return "HIGH";
  if (score >= 0.55) return "MEDIUM";
  return "LOW";
}

export function normalizeDbVerificationStatus(status?: string | null): ItemVerificationStatus {
  switch (status) {
    case "VERIFIED":
      return "VERIFIED";
    case "INCORRECT":
      return "INCORRECT";
    case "NEEDS_REVIEW":
    case "FLAGGED":
      return "NEEDS_REVIEW";
    default:
      return "UNREVIEWED";
  }
}

export function makeKeyPointItemKey(index: number): string {
  return `key-point-${index}`;
}

export function makeExtractedItemKey(category: string, index: number): string {
  return `extract-${category}-${index}`;
}

export interface VerifiableItemEntry {
  itemKey: string;
  sourceTab: "key-points" | "extracted";
  categoryLabel: string;
  title: string;
  detail: string;
  location: string;
  region: string;
  quote: string;
  pageNumber?: number;
  confidenceScore: number;
  confidenceTier: ConfidenceTier;
  status: ItemVerificationStatus;
}

export interface VerificationSummaryStats {
  total: number;
  verified: number;
  incorrect: number;
  needsReview: number;
  unreviewed: number;
  percentVerified: number;
  lowConfidenceCount: number;
  /** Unverified items prioritized by lowest confidence / needs-review first. */
  priorityQueue: VerifiableItemEntry[];
}

export function computeVerificationSummary(items: VerifiableItemEntry[]): VerificationSummaryStats {
  const total = items.length;
  let verified = 0;
  let incorrect = 0;
  let needsReview = 0;
  let unreviewed = 0;
  let lowConfidenceCount = 0;

  for (const item of items) {
    if (item.confidenceTier === "LOW") {
      lowConfidenceCount += 1;
    }
    switch (item.status) {
      case "VERIFIED":
        verified += 1;
        break;
      case "INCORRECT":
        incorrect += 1;
        break;
      case "NEEDS_REVIEW":
        needsReview += 1;
        break;
      default:
        unreviewed += 1;
        break;
    }
  }

  const percentVerified = total === 0 ? 0 : Math.round((verified / total) * 100);

  // Review queue: items that are not yet VERIFIED or INCORRECT, prioritizing LOW confidence & NEEDS_REVIEW
  const priorityQueue = items
    .filter((item) => item.status === "UNREVIEWED" || item.status === "NEEDS_REVIEW")
    .sort((a, b) => {
      // 1. Explicitly marked NEEDS_REVIEW first
      const aNeeds = a.status === "NEEDS_REVIEW" ? 0 : 1;
      const bNeeds = b.status === "NEEDS_REVIEW" ? 0 : 1;
      if (aNeeds !== bNeeds) return aNeeds - bNeeds;

      // 2. Lowest confidence score first
      if (a.confidenceScore !== b.confidenceScore) {
        return a.confidenceScore - b.confidenceScore;
      }

      return a.itemKey.localeCompare(b.itemKey);
    });

  return {
    total,
    verified,
    incorrect,
    needsReview,
    unreviewed,
    percentVerified,
    lowConfidenceCount,
    priorityQueue,
  };
}

export interface TextHighlightRange {
  start: number;
  end: number;
}

/**
 * Finds the best matching character range in `sourceText` for a given `quote`.
 * Handles exact matches, case-insensitive matches, and minor whitespace/OCR drift via token windows.
 */
export function findBestQuoteMatch(sourceText: string, quote?: string): TextHighlightRange | null {
  if (!sourceText || !quote) return null;
  const cleanedQuote = quote.trim();
  if (cleanedQuote.length < 6 || cleanedQuote.toLowerCase() === "not found") {
    return null;
  }

  const lowerSource = sourceText.toLowerCase();
  const lowerQuote = cleanedQuote.toLowerCase();

  // 1. Direct exact substring match
  const exactIdx = lowerSource.indexOf(lowerQuote);
  if (exactIdx !== -1) {
    return { start: exactIdx, end: exactIdx + cleanedQuote.length };
  }

  // 2. Leading 48-char prefix match
  if (lowerQuote.length > 48) {
    const prefix = lowerQuote.slice(0, 48).trim();
    const prefixIdx = lowerSource.indexOf(prefix);
    if (prefixIdx !== -1) {
      return {
        start: prefixIdx,
        end: Math.min(sourceText.length, prefixIdx + cleanedQuote.length),
      };
    }
  }

  // 3. Sliding 4-word phrase fallback for minor punctuation/newline drift
  const words = cleanedQuote
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  for (let windowSize = Math.min(5, words.length); windowSize >= 3; windowSize -= 1) {
    for (let i = 0; i <= words.length - windowSize; i += 1) {
      const phrasePattern = words
        .slice(i, i + windowSize)
        .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("[\\s\\W]{1,12}");
      const regex = new RegExp(phrasePattern, "i");
      const match = regex.exec(sourceText);
      if (match && match.index !== undefined) {
        return { start: match.index, end: match.index + match[0].length };
      }
    }
  }

  return null;
}

export interface SpatialOverlayBox {
  topPct: number;
  leftPct: number;
  widthPct: number;
  heightPct: number;
  label: string;
}

/**
 * Converts a region label (e.g. "Top header", "Bottom-right margin note", "Center plot area")
 * or normalized [ymin, xmin, ymax, xmax] (0-1000 scale) into CSS percentage coordinates for image overlay.
 */
export function parseRegionToOverlayBox(
  region?: string,
  boundingBox?: [number, number, number, number] | null
): SpatialOverlayBox | null {
  if (boundingBox && boundingBox.length === 4) {
    const [ymin, xmin, ymax, xmax] = boundingBox;
    const topPct = Math.max(0, Math.min(100, ymin / 10));
    const leftPct = Math.max(0, Math.min(100, xmin / 10));
    const heightPct = Math.max(5, Math.min(100 - topPct, (ymax - ymin) / 10));
    const widthPct = Math.max(5, Math.min(100 - leftPct, (xmax - xmin) / 10));
    return { topPct, leftPct, widthPct, heightPct, label: region || "Highlighted region" };
  }

  if (!region) return null;
  const text = region.trim();
  if (!text || text.toLowerCase() === "not found") return null;

  const lower = text.toLowerCase();

  let topPct = 22;
  let heightPct = 52;
  let leftPct = 10;
  let widthPct = 80;

  if (/\b(top|header|title|upper|opening)\b/.test(lower)) {
    topPct = 4;
    heightPct = 26;
  } else if (/\b(bottom|footer|lower)\b/.test(lower)) {
    topPct = 70;
    heightPct = 25;
  } else if (/\b(center|middle|plot|diagram|chart|body|table)\b/.test(lower)) {
    topPct = 24;
    heightPct = 50;
  }

  if (/\bleft\b/.test(lower)) {
    leftPct = 4;
    widthPct = 46;
  } else if (/\bright\b|\bmargin\b/.test(lower)) {
    leftPct = 52;
    widthPct = 44;
  } else if (/\bcenter\b|\bmiddle\b/.test(lower)) {
    leftPct = 14;
    widthPct = 72;
  }

  return { topPct, leftPct, widthPct, heightPct, label: text };
}
