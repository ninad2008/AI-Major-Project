import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  clearDemoWorkspace,
  getDemoWorkspaceStatus,
  preloadDemoWorkspace,
} from "@/lib/demo-mode/manager";
import { GUIDED_DEMO_STEPS } from "@/lib/demo-mode/types";

describe("Demo Mode preloader, idempotency & reset", () => {
  const testEmail = `demo-mode-test-${Date.now()}@studylens.test`;
  let userId: string | null = null;
  let personalDocId: string | null = null;

  afterAll(async () => {
    if (userId) {
      await clearDemoWorkspace(userId);
      if (personalDocId) {
        await prisma.document.deleteMany({ where: { id: personalDocId } });
      }
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  });

  it("preloads all 5 sample documents with processed results, resets cleanly, and preserves personal documents", async () => {
    const user = await prisma.user.create({
      data: {
        email: testEmail,
        name: "Demo Test User",
      },
      select: { id: true },
    });
    userId = user.id;

    // Create a non-demo personal document to ensure reset/clear never touches user files
    const personalDoc = await prisma.document.create({
      data: {
        userId,
        title: "My Personal Thesis Draft",
        originalFilename: "thesis.pdf",
        mimeType: "application/pdf",
        type: "PDF",
        sizeBytes: 1024,
        storagePath: "personal-test/original.pdf",
        tagsJson: JSON.stringify(["thesis"]),
        status: "READY",
      },
      select: { id: true },
    });
    personalDocId = personalDoc.id;

    // 1. Initial status is inactive
    const initial = await getDemoWorkspaceStatus(userId);
    expect(initial.active).toBe(false);
    expect(initial.loadedCount).toBe(0);

    // 2. Preload all 5 sample documents completely offline
    const loaded = await preloadDemoWorkspace(userId);
    expect(loaded.active).toBe(true);
    expect(loaded.loadedCount).toBe(5);
    expect(loaded.primaryDocumentId).toBeTruthy();
    expect(loaded.scannedDocumentId).toBeTruthy();
    expect(loaded.blurryDocumentId).toBeTruthy();
    expect(loaded.slidesDocumentId).toBeTruthy();
    expect(loaded.docxDocumentId).toBeTruthy();
    expect(loaded.stats.promptLabRuns).toBe(3);
    expect(loaded.stats.testCaseRuns).toBe(5);
    expect(loaded.stats.automationRuns).toBeGreaterThanOrEqual(5);
    expect(loaded.stats.verifiedCitations).toBeGreaterThanOrEqual(2);
    expect(loaded.stats.totalCitations).toBeGreaterThan(loaded.stats.verifiedCitations);

    // 3. Guided Demo Path resolves all 7 routes cleanly
    expect(GUIDED_DEMO_STEPS.map((s) => s.id)).toEqual([
      "upload",
      "results",
      "verify",
      "prompt-lab",
      "test-cases",
      "automation",
      "workflow",
    ]);
    for (const step of GUIDED_DEMO_STEPS) {
      expect(step.getHref(loaded)).toMatch(/^\//);
    }

    // 4. Calling preload again without forceReset is idempotent (returns same IDs)
    const idempotent = await preloadDemoWorkspace(userId);
    expect(idempotent.primaryDocumentId).toBe(loaded.primaryDocumentId);
    expect(idempotent.loadedCount).toBe(5);

    // 5. Reset replaces demo docs cleanly with fresh IDs while keeping personal doc intact
    const reset = await preloadDemoWorkspace(userId, { forceReset: true });
    expect(reset.active).toBe(true);
    expect(reset.loadedCount).toBe(5);
    expect(reset.primaryDocumentId).not.toBe(loaded.primaryDocumentId);

    const personalStillExists = await prisma.document.findUnique({
      where: { id: personalDocId },
      select: { id: true },
    });
    expect(personalStillExists?.id).toBe(personalDocId);

    // 6. Clear exits Demo Mode and preserves personal doc
    const cleared = await clearDemoWorkspace(userId);
    expect(cleared.deletedDocuments).toBe(5);

    const afterClear = await getDemoWorkspaceStatus(userId);
    expect(afterClear.active).toBe(false);
    expect(afterClear.loadedCount).toBe(0);

    const personalAfterClear = await prisma.document.findUnique({
      where: { id: personalDocId },
      select: { id: true },
    });
    expect(personalAfterClear?.id).toBe(personalDocId);
  });
});
