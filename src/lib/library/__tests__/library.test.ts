import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DocumentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getDashboardSummary, listLibraryDocuments, normalizeTags } from "@/lib/library/query";

describe("Library deep search, filters, tags & Dashboard summary", () => {
  let courseId = "";
  let docAId = "";
  let docBId = "";

  beforeAll(async () => {
    const course = await prisma.collection.create({
      data: {
        name: "PHYS-204-Test-Course",
        color: "#1B5E63",
      },
    });
    courseId = course.id;

    const docA = await prisma.document.create({
      data: {
        title: "Lecture 7 Notes",
        originalFilename: "lec7.pdf",
        mimeType: "application/pdf",
        type: DocumentType.PDF,
        sizeBytes: 3000,
        storagePath: "uploads/test-lib-a.pdf",
        pageCount: 2,
        qualityRating: "READABLE",
        status: "READY",
        collectionId: courseId,
        tagsJson: JSON.stringify(["midterm", "thermodynamics"]),
        processingJobs: {
          create: {
            status: "DONE",
            routePath: "text",
            steps: {
              create: [
                {
                  stepKey: "SUMMARISATION",
                  label: "Summarisation",
                  status: "SUCCEEDED",
                  outputJson: JSON.stringify({
                    shortSummary:
                      "Explains reversible Carnot cycles and entropy limits for heat engines.",
                    detailedSummary: "Full thermodynamic synthesis.",
                    keyPoints: [
                      {
                        title: "Entropy Bound",
                        detail: "Universe entropy increases for spontaneous processes.",
                        sourceReference: { location: "Page 1", region: "Sec 2", quote: "dS >= 0" },
                        confidence: 0.95,
                      },
                    ],
                    firstYearExplanation: {
                      overview: "Simple heat flow overview.",
                      analogy: "Waterwheel analogy.",
                      whyItMatters: "Power plant design.",
                      prerequisiteTerms: [],
                    },
                    missingOrUnclearSections: [],
                  }),
                },
                {
                  stepKey: "INFORMATION_EXTRACTION",
                  label: "Extraction",
                  status: "SUCCEEDED",
                  outputJson: JSON.stringify({
                    dates: [],
                    deadlines: [
                      {
                        deliverable: "Problem Set Quantum-42",
                        dueDate: "October 29, 2026",
                        weightOrPenalty: "15%",
                        status: "found",
                        sourceReference: { location: "Page 2", region: "Footer", quote: "Oct 29" },
                        confidence: 0.94,
                      },
                    ],
                    names: [],
                    definitions: [],
                    formulas: [],
                    gradingCriteria: [],
                    actionItems: [],
                    notFoundCategories: [],
                    unclearFindings: [],
                  }),
                },
              ],
            },
          },
        },
      },
    });
    docAId = docA.id;

    const docB = await prisma.document.create({
      data: {
        title: "Blurry Lab Photo",
        originalFilename: "lab-board.png",
        mimeType: "image/png",
        type: DocumentType.IMAGE,
        sizeBytes: 1500,
        storagePath: "uploads/test-lib-b.png",
        pageCount: 1,
        requiresVisionOcr: true,
        qualityRating: "POOR",
        status: "READY",
        tagsJson: JSON.stringify(["lab-photo"]),
        citations: {
          create: [
            {
              itemKey: "lib-test-low-cit",
              pageNumber: 1,
              quote: "Smeared room number on whiteboard",
              confidence: "LOW",
              verificationStatus: "NEEDS_REVIEW",
            },
          ],
        },
      },
    });
    docBId = docB.id;
  });

  afterAll(async () => {
    await prisma.document.deleteMany({ where: { id: { in: [docAId, docBId].filter(Boolean) } } });
    if (courseId) {
      await prisma.collection.deleteMany({ where: { id: courseId } });
    }
  });

  it("normalizes and deduplicates document tags cleanly", () => {
    expect(normalizeTags([" Midterm ", "midterm", "  Exam   Prep ", ""])).toEqual([
      "Midterm",
      "Exam Prep",
    ]);
  });

  it("searches across summaries and extracted deadlines with match snippets and applies filters", async () => {
    // Search a term present ONLY in the extracted deadline (not in title/filename)
    const deadlineHit = await listLibraryDocuments({ q: "Quantum-42" });
    expect(deadlineHit.documents.some((d) => d.id === docAId)).toBe(true);
    const matchedDoc = deadlineHit.documents.find((d) => d.id === docAId)!;
    expect(matchedDoc.matchSnippet).toContain("Deadline:");
    expect(matchedDoc.matchSnippet).toContain("Quantum-42");

    // Search a term present ONLY in shortSummary
    const summaryHit = await listLibraryDocuments({ q: "reversible Carnot cycles" });
    expect(summaryHit.documents.some((d) => d.id === docAId)).toBe(true);

    // Filter by course, type, quality, tag & dateRange
    const filtered = await listLibraryDocuments({
      type: "PDF",
      course: courseId,
      quality: "READABLE",
      tag: "thermodynamics",
      dateRange: "24H",
    });
    expect(filtered.documents.map((d) => d.id)).toEqual([docAId]);
  });

  it("builds Dashboard summary including processing stats and items needing review", async () => {
    const dashboard = await getDashboardSummary();
    expect(dashboard.stats.totalDocuments).toBeGreaterThanOrEqual(2);
    expect(dashboard.recentDocuments.length).toBeGreaterThanOrEqual(2);
    expect(
      dashboard.reviewItems.some(
        (item) => item.documentId === docBId && item.badgeLabel === "Needs Review"
      )
    ).toBe(true);
    expect(
      dashboard.reviewItems.some(
        (item) => item.documentId === docBId && item.badgeLabel === "Poor Quality"
      )
    ).toBe(true);
  });
});
