import fs from "node:fs/promises";
import { afterAll, describe, expect, it } from "vitest";
import { DocumentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  checkRateLimit,
  clearRateLimitBuckets,
  sanitizeDocumentTitle,
  sanitizeUploadFilename,
  verifySameOriginCsrf,
} from "@/lib/security";
import {
  assertDocumentOwnedByUser,
  deleteAllDocumentsForUser,
  deleteUserAccountCompletely,
} from "@/lib/ownership";
import { listLibraryDocuments } from "@/lib/library/query";
import { resolveSafeStoragePath, saveOriginalFile } from "@/lib/storage";

describe("Password hashing, rate limiting, CSRF & upload sanitisation", () => {
  it("hashes passwords with unique scrypt salts and verifies safely", async () => {
    const h1 = await hashPassword("StudyLens2026!");
    const h2 = await hashPassword("StudyLens2026!");
    expect(h1).not.toBe(h2);
    expect(h1.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("StudyLens2026!", h1)).toBe(true);
    expect(await verifyPassword("WrongPassword!", h1)).toBe(false);
  });

  it("enforces sliding-window rate limits cleanly", () => {
    clearRateLimitBuckets();
    const key = "test:security:bucket";
    const r1 = checkRateLimit(key, { limit: 2, windowMs: 60_000 });
    const r2 = checkRateLimit(key, { limit: 2, windowMs: 60_000 });
    const r3 = checkRateLimit(key, { limit: 2, windowMs: 60_000 });

    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);
    expect(r3.allowed).toBe(false);
    expect(r3.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("rejects cross-site CSRF mutations and allows same-origin requests", () => {
    const getReq = new Request("http://localhost:3000/api/library", { method: "GET" });
    expect(verifySameOriginCsrf(getReq).ok).toBe(true);

    const sameOriginPost = new Request("http://localhost:3000/api/documents", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "sec-fetch-site": "same-origin",
      },
    });
    expect(verifySameOriginCsrf(sameOriginPost).ok).toBe(true);

    const evilOriginPost = new Request("http://localhost:3000/api/account", {
      method: "DELETE",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example",
      },
    });
    expect(verifySameOriginCsrf(evilOriginPost).ok).toBe(false);

    const crossSiteFetch = new Request("http://localhost:3000/api/documents/bulk", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(verifySameOriginCsrf(crossSiteFetch).ok).toBe(false);
  });

  it("sanitizes path traversal, BiDi RLO spoofing & control chars from filenames and titles", () => {
    expect(sanitizeUploadFilename("../../etc/passwd.pdf")).toBe("passwd.pdf");
    expect(sanitizeUploadFilename("notes\u202Efdp.exe")).not.toContain("\u202E");
    expect(sanitizeUploadFilename("my\u0000lecture\nnotes.docx")).toBe("mylecturenotes.docx");
    expect(sanitizeDocumentTitle("<script>alert(1)</script> PHYS 204")).toBe(
      "scriptalert(1)/script PHYS 204"
    );
  });
});

describe("Per-user data isolation, delete-my-documents & delete-account", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const id of userIds) {
      const exists = await prisma.user.findUnique({ where: { id }, select: { id: true } });
      if (exists) {
        await deleteUserAccountCompletely(id);
      }
    }
  });

  it("strictly isolates documents per user and removes both files and DB rows on deletion", async () => {
    const suffix = Date.now();
    const alice = await prisma.user.create({
      data: { email: `alice-${suffix}@test.edu`, name: "Alice" },
    });
    const bob = await prisma.user.create({
      data: { email: `bob-${suffix}@test.edu`, name: "Bob" },
    });
    userIds.push(alice.id, bob.id);

    const aliceDoc = await prisma.document.create({
      data: {
        userId: alice.id,
        title: "Alice Private Syllabus",
        originalFilename: "alice.pdf",
        mimeType: "application/pdf",
        type: DocumentType.PDF,
        sizeBytes: 128,
        storagePath: "pending",
        status: "READY",
      },
    });
    const aliceStoragePath = await saveOriginalFile(aliceDoc.id, ".pdf", Buffer.from("%PDF-1.4\n"));
    await prisma.document.update({
      where: { id: aliceDoc.id },
      data: { storagePath: aliceStoragePath },
    });

    const bobDoc = await prisma.document.create({
      data: {
        userId: bob.id,
        title: "Bob Private Notes",
        originalFilename: "bob.pdf",
        mimeType: "application/pdf",
        type: DocumentType.PDF,
        sizeBytes: 128,
        storagePath: "pending",
        status: "READY",
      },
    });
    const bobStoragePath = await saveOriginalFile(bobDoc.id, ".pdf", Buffer.from("%PDF-1.4\n"));
    await prisma.document.update({
      where: { id: bobDoc.id },
      data: { storagePath: bobStoragePath },
    });

    // Strict per-user isolation in Library query
    const aliceLib = await listLibraryDocuments({}, prisma, alice.id);
    expect(aliceLib.documents.map((d) => d.id)).toEqual([aliceDoc.id]);

    const bobLib = await listLibraryDocuments({}, prisma, bob.id);
    expect(bobLib.documents.map((d) => d.id)).toEqual([bobDoc.id]);

    // Ownership guard blocks cross-user access
    await expect(assertDocumentOwnedByUser(aliceDoc.id, alice.id)).resolves.toBeUndefined();
    await expect(assertDocumentOwnedByUser(aliceDoc.id, bob.id)).rejects.toThrow(
      "Document not found."
    );

    // Delete My Documents wipes Alice's files on disk + DB rows without touching Bob
    const aliceFullPath = resolveSafeStoragePath(aliceStoragePath);
    const bobFullPath = resolveSafeStoragePath(bobStoragePath);
    await expect(fs.stat(aliceFullPath)).resolves.toBeTruthy();

    const wiped = await deleteAllDocumentsForUser(alice.id);
    expect(wiped.deletedDocuments).toBe(1);
    await expect(fs.stat(aliceFullPath)).rejects.toThrow();
    expect(await prisma.document.count({ where: { userId: alice.id } })).toBe(0);

    // Bob's file and DB record remain untouched
    await expect(fs.stat(bobFullPath)).resolves.toBeTruthy();
    expect(await prisma.document.count({ where: { userId: bob.id } })).toBe(1);

    // Delete Account removes Bob's files, documents, and User row
    await deleteUserAccountCompletely(bob.id);
    await expect(fs.stat(bobFullPath)).rejects.toThrow();
    expect(await prisma.user.findUnique({ where: { id: bob.id } })).toBeNull();
  });
});
