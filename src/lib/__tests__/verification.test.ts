import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  computeVerificationSummary,
  findBestQuoteMatch,
  makeExtractedItemKey,
  makeKeyPointItemKey,
  parseRegionToOverlayBox,
  scoreToConfidenceTier,
  type VerifiableItemEntry,
} from "@/lib/verification";
import { syncSummarisationResults } from "@/lib/pipeline/persist-results";
import { DOCUMENT_SUMMARISATION_PROMPT } from "@/lib/prompts";

describe("Source verification helpers", () => {
  it("maps numeric confidence scores to High / Medium / Low tiers", () => {
    expect(scoreToConfidenceTier(0.95)).toBe("HIGH");
    expect(scoreToConfidenceTier(0.8)).toBe("HIGH");
    expect(scoreToConfidenceTier(0.79)).toBe("MEDIUM");
    expect(scoreToConfidenceTier(0.55)).toBe("MEDIUM");
    expect(scoreToConfidenceTier(0.54)).toBe("LOW");
    expect(scoreToConfidenceTier(0.1)).toBe("LOW");
  });

  it("computes Verification Summary stats and prioritizes Needs Review & low-confidence items first", () => {
    const items: VerifiableItemEntry[] = [
      {
        itemKey: makeKeyPointItemKey(0),
        sourceTab: "key-points",
        categoryLabel: "Key Point",
        title: "High confidence unreviewed",
        detail: "Detail",
        location: "Page 1",
        region: "Top",
        quote: "Quote 1",
        confidenceScore: 0.94,
        confidenceTier: "HIGH",
        status: "UNREVIEWED",
      },
      {
        itemKey: makeExtractedItemKey("deadlines", 0),
        sourceTab: "extracted",
        categoryLabel: "Deadline",
        title: "Low confidence unreviewed",
        detail: "Detail",
        location: "Page 2",
        region: "Footer",
        quote: "Quote 2",
        confidenceScore: 0.41,
        confidenceTier: "LOW",
        status: "UNREVIEWED",
      },
      {
        itemKey: makeExtractedItemKey("formulas", 0),
        sourceTab: "extracted",
        categoryLabel: "Formula",
        title: "Marked needs review",
        detail: "Detail",
        location: "Page 3",
        region: "Eq 1",
        quote: "Quote 3",
        confidenceScore: 0.72,
        confidenceTier: "MEDIUM",
        status: "NEEDS_REVIEW",
      },
      {
        itemKey: makeExtractedItemKey("dates", 0),
        sourceTab: "extracted",
        categoryLabel: "Date",
        title: "Already verified",
        detail: "Detail",
        location: "Page 1",
        region: "Header",
        quote: "Quote 4",
        confidenceScore: 0.96,
        confidenceTier: "HIGH",
        status: "VERIFIED",
      },
      {
        itemKey: makeExtractedItemKey("names", 0),
        sourceTab: "extracted",
        categoryLabel: "Name",
        title: "Marked incorrect",
        detail: "Detail",
        location: "Page 4",
        region: "Margin",
        quote: "Quote 5",
        confidenceScore: 0.5,
        confidenceTier: "LOW",
        status: "INCORRECT",
      },
    ];

    const summary = computeVerificationSummary(items);
    expect(summary.total).toBe(5);
    expect(summary.verified).toBe(1);
    expect(summary.incorrect).toBe(1);
    expect(summary.needsReview).toBe(1);
    expect(summary.unreviewed).toBe(2);
    expect(summary.percentVerified).toBe(20);
    expect(summary.lowConfidenceCount).toBe(2);

    // Priority queue excludes VERIFIED and INCORRECT, putting NEEDS_REVIEW first, then lowest confidence
    expect(summary.priorityQueue.map((i) => i.title)).toEqual([
      "Marked needs review",
      "Low confidence unreviewed",
      "High confidence unreviewed",
    ]);
  });

  it("matches source quotes cleanly even with minor whitespace/punctuation drift", () => {
    const source =
      "In enzyme kinetics, Km is defined as the substrate concentration at which reaction velocity equals half of Vmax.";
    const exact = findBestQuoteMatch(source, "substrate concentration at which reaction velocity");
    expect(exact).not.toBeNull();
    expect(source.slice(exact!.start, exact!.end)).toContain("substrate concentration");

    const fuzzy = findBestQuoteMatch(
      source,
      "substrate  concentration, at which reaction velocity equals"
    );
    expect(fuzzy).not.toBeNull();
  });

  it("maps spatial region descriptors and normalized bounding boxes to image overlay coords", () => {
    const marginBox = parseRegionToOverlayBox("Bottom-right margin note");
    expect(marginBox).not.toBeNull();
    expect(marginBox!.topPct).toBeGreaterThan(50);
    expect(marginBox!.leftPct).toBeGreaterThan(40);

    const exactBox = parseRegionToOverlayBox("Equation box", [100, 200, 350, 800]);
    expect(exactBox).toEqual({
      topPct: 10,
      leftPct: 20,
      heightPct: 25,
      widthPct: 60,
      label: "Equation box",
    });
  });
});

describe("Database persistence for source verification", () => {
  let testDocId: string | null = null;

  afterAll(async () => {
    if (testDocId) {
      await prisma.document.delete({ where: { id: testDocId } }).catch(() => {});
    }
  });

  it("persists Verified / Incorrect / Needs review statuses and preserves them across re-syncs", async () => {
    const doc = await prisma.document.create({
      data: {
        title: "Verification Persistence Test",
        originalFilename: "verify-test.pdf",
        mimeType: "application/pdf",
        type: "PDF",
        sizeBytes: 1024,
        storagePath: "test/verify.pdf",
        status: "READY",
      },
    });
    testDocId = doc.id;

    // 1. Persist initial summarisation results (creates key-point-0 citation)
    await syncSummarisationResults(
      prisma,
      doc.id,
      "gemini-2.5-flash",
      DOCUMENT_SUMMARISATION_PROMPT.mockOutput
    );

    const kpKey = makeKeyPointItemKey(0);

    // 2. Mark key-point-0 as VERIFIED and an extracted item as INCORRECT
    await prisma.citation.upsert({
      where: { documentId_itemKey: { documentId: doc.id, itemKey: kpKey } },
      update: { verificationStatus: "VERIFIED", verifiedAt: new Date() },
      create: {
        documentId: doc.id,
        itemKey: kpKey,
        pageNumber: 1,
        quote: "Quote",
        verificationStatus: "VERIFIED",
        verifiedAt: new Date(),
      },
    });

    const extractKey = makeExtractedItemKey("deadlines", 0);
    await prisma.citation.upsert({
      where: { documentId_itemKey: { documentId: doc.id, itemKey: extractKey } },
      update: { verificationStatus: "INCORRECT" },
      create: {
        documentId: doc.id,
        itemKey: extractKey,
        pageNumber: 2,
        quote: "Deadline quote",
        verificationStatus: "INCORRECT",
      },
    });

    // 3. Re-running summarisation sync must preserve user's VERIFIED status on key-point-0
    await syncSummarisationResults(
      prisma,
      doc.id,
      "gemini-2.5-flash",
      DOCUMENT_SUMMARISATION_PROMPT.mockOutput
    );

    const savedKp = await prisma.citation.findUnique({
      where: { documentId_itemKey: { documentId: doc.id, itemKey: kpKey } },
    });
    const savedDeadline = await prisma.citation.findUnique({
      where: { documentId_itemKey: { documentId: doc.id, itemKey: extractKey } },
    });

    expect(savedKp?.verificationStatus).toBe("VERIFIED");
    expect(savedKp?.verifiedAt).not.toBeNull();
    expect(savedDeadline?.verificationStatus).toBe("INCORRECT");
  });
});
