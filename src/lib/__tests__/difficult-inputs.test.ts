import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { deleteDocumentStorage, saveOriginalFile } from "@/lib/storage";
import { AiService } from "@/lib/ai/service";
import { createProcessingJob, executePipelineJob } from "@/lib/pipeline/runner";
import { parsePdfBuffer } from "@/lib/parsers/pdf";
import { parseDocxBuffer } from "@/lib/parsers/docx";
import { parsePptxBuffer } from "@/lib/parsers/pptx";
import { parseImageBuffer } from "@/lib/parsers/image";
import { detectMixedLanguageText, DocumentInputError } from "@/lib/document-quality";
import {
  createSampleDocx,
  createSamplePptx,
  createScannedImagePdf,
  createSyntheticJpeg,
  createSyntheticPdf,
  createSyntheticPng,
  createTextPdf,
} from "@/lib/parsers/__tests__/fixtures";

function createExifRotatedJpeg(width: number, height: number, orientation: number): Buffer {
  // Build minimal APP1 Exif segment with TIFF little-endian IFD containing Orientation tag 0x0112
  const tiffHeader = Buffer.alloc(8);
  tiffHeader.write("II", 0, "ascii");
  tiffHeader.writeUInt16LE(42, 2);
  tiffHeader.writeUInt32LE(8, 4); // IFD0 immediately follows header

  const ifd = Buffer.alloc(2 + 12 + 4);
  ifd.writeUInt16LE(1, 0); // 1 tag entry
  ifd.writeUInt16LE(0x0112, 2); // Tag: Orientation
  ifd.writeUInt16LE(3, 4); // Type: SHORT
  ifd.writeUInt32LE(1, 6); // Count: 1
  ifd.writeUInt16LE(orientation, 10); // Value: orientation (e.g., 6 = 90° CW)
  ifd.writeUInt32LE(0, 14); // Next IFD offset

  const exifBody = Buffer.concat([Buffer.from("Exif\0\0", "ascii"), tiffHeader, ifd]);
  const app1 = Buffer.alloc(4 + exifBody.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(exifBody.length + 2, 2);
  exifBody.copy(app1, 4);

  const baseJpeg = createSyntheticJpeg(width, height);
  // Insert APP1 right after SOI (0xFF 0xD8)
  return Buffer.concat([baseJpeg.subarray(0, 2), app1, baseJpeg.subarray(2)]);
}

function createPasswordProtectedPdfFixture(): Buffer {
  // Minimal PDF trailer declaring an /Encrypt security dictionary so pdfjs-dist throws PasswordException
  const content = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj",
    "3 0 obj << /Filter /Standard /V 2 /R 3 /Length 128 /P -4 /O <00112233445566778899AABBCCDDEEFF00112233445566778899AABBCCDDEEFF> /U <00112233445566778899AABBCCDDEEFF00112233445566778899AABBCCDDEEFF> >> endobj",
    "trailer << /Root 1 0 R /Encrypt 3 0 R /ID [<0123456789ABCDEF> <0123456789ABCDEF>] >>",
    "%%EOF",
  ].join("\n");
  return Buffer.from(content, "latin1");
}

describe("Difficult inputs hardening across all 6 edge cases", () => {
  const createdDocIds: string[] = [];

  afterAll(async () => {
    for (const id of createdDocIds) {
      await prisma.document.delete({ where: { id } }).catch(() => {});
      await deleteDocumentStorage(id).catch(() => {});
    }
  });

  it("1. detects scanned PDFs, flags SCANNED_DOCUMENT, and assigns Partially readable quality", async () => {
    const scannedPdf = createScannedImagePdf(2);
    const parsed = await parsePdfBuffer(scannedPdf, "scanned-lecture.pdf");

    expect(parsed.requiresVisionOcr).toBe(true);
    expect(parsed.qualityRating).toBe("PARTIALLY_READABLE");
    expect(parsed.diagnostics.some((d) => d.code === "SCANNED_DOCUMENT")).toBe(true);
  });

  it("2. detects blurry/low-res and EXIF-rotated images with BLURRY_OR_ROTATED_IMAGE", async () => {
    // Blurry low-res + 90° rotated
    const blurryRotated = createExifRotatedJpeg(420, 300, 6);
    const poorRes = await parseImageBuffer(blurryRotated, "sideways-blurry.jpg");

    expect(poorRes.qualityRating).toBe("POOR");
    expect(poorRes.metadata.rotationDegrees).toBe(90);
    expect(poorRes.diagnostics).toHaveLength(1);
    expect(poorRes.diagnostics[0].code).toBe("BLURRY_OR_ROTATED_IMAGE");
    expect(poorRes.diagnostics[0].explanation).toMatch(/90°/);

    // High-res but 270° rotated -> Partially readable
    const sharpRotated = createExifRotatedJpeg(1600, 1200, 8);
    const partialRes = await parseImageBuffer(sharpRotated, "rotated-board.jpg");
    expect(partialRes.qualityRating).toBe("PARTIALLY_READABLE");
    expect(partialRes.metadata.rotationDegrees).toBe(270);
    expect(partialRes.diagnostics[0].code).toBe("BLURRY_OR_ROTATED_IMAGE");
  });

  it("3. detects partially empty documents (PDF & PPTX) listing blank pages/slides", async () => {
    const pdfWithBlankPage = createTextPdf([
      [
        "Chapter 1: Cell Signaling Pathways",
        "Ligands bind transmembrane receptors and trigger intracellular phosphorylation cascades.",
      ],
      [], // blank page 2
      [
        "Chapter 2: Second Messengers",
        "Cyclic AMP and calcium ions amplify extracellular signals inside target cells.",
      ],
    ]);

    const parsedPdf = await parsePdfBuffer(pdfWithBlankPage, "partial-blank.pdf");
    expect(parsedPdf.qualityRating).toBe("PARTIALLY_READABLE");
    const emptyDiag = parsedPdf.diagnostics.find((d) => d.code === "PARTIALLY_EMPTY_DOCUMENT");
    expect(emptyDiag).toBeDefined();
    expect(emptyDiag?.explanation).toContain("2");

    const pptxWithBlankSlide = await createSamplePptx({
      slides: [
        { slideNumber: 1, lines: ["Introduction to Macroeconomics", "GDP and inflation basics."] },
        { slideNumber: 2, lines: [""] },
      ],
    });
    const parsedPptx = await parsePptxBuffer(pptxWithBlankSlide, "partial-deck.pptx");
    expect(parsedPptx.qualityRating).toBe("PARTIALLY_READABLE");
    expect(parsedPptx.diagnostics.some((d) => d.code === "PARTIALLY_EMPTY_DOCUMENT")).toBe(true);
  });

  it("4. detects mixed-language text across scripts and bilingual Latin prose", async () => {
    const multiScript = detectMixedLanguageText(
      "Chapter 3: Thermodynamics and ऊर्जा संरक्षण (Energy Conservation in Physics)."
    );
    expect(multiScript.isMixed).toBe(true);
    expect(multiScript.detectedLabels).toContain("Latin");
    expect(multiScript.detectedLabels).toContain("Devanagari");

    const mixedDocx = await createSampleDocx({
      heading: "Bilingual Study Guide",
      paragraphs: [
        "This chapter explains photosynthesis and cellular respiration for the midterm exam.",
        "इस अध्याय में प्रकाश संश्लेषण और कोशिकीय श्वसन की प्रक्रिया को विस्तार से समझाया गया है।",
      ],
    });
    const parsedDocx = await parseDocxBuffer(mixedDocx, "bilingual-notes.docx");
    expect(parsedDocx.qualityRating).toBe("PARTIALLY_READABLE");
    expect(parsedDocx.diagnostics.some((d) => d.code === "MIXED_LANGUAGE_TEXT")).toBe(true);
  });

  it("5. detects password-protected PDFs, sets Poor quality, and NEVER invokes AI (zero fabrication)", async () => {
    const encryptedPdf = createPasswordProtectedPdfFixture();

    await expect(parsePdfBuffer(encryptedPdf, "locked-exam.pdf")).rejects.toSatisfy(
      (err: unknown) => err instanceof DocumentInputError && err.code === "PASSWORD_PROTECTED_PDF"
    );

    const doc = await prisma.document.create({
      data: {
        title: "Locked Exam PDF",
        originalFilename: "locked-exam.pdf",
        mimeType: "application/pdf",
        type: "PDF",
        sizeBytes: encryptedPdf.length,
        storagePath: "pending",
        status: "UPLOADED",
      },
    });
    createdDocIds.push(doc.id);
    const path = await saveOriginalFile(doc.id, ".pdf", encryptedPdf);
    await prisma.document.update({ where: { id: doc.id }, data: { storagePath: path } });

    const job = await createProcessingJob(doc.id);
    const aiSpy = vi.fn();
    const spyAi = new AiService({
      apiKey: "test",
      defaultModel: "gemini-2.5-flash",
      mockMode: false,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 0,
      transport: { mode: "live", generate: aiSpy },
      logSink: () => {},
    });

    const result = await executePipelineJob(job.id, { aiService: spyAi });
    expect(result.status).toBe("FAILED");
    expect(result.document.qualityRating).toBe("POOR");
    expect(result.document.diagnostics[0]?.code).toBe("PASSWORD_PROTECTED_PDF");
    expect(aiSpy).not.toHaveBeenCalled();
  });

  it("6. detects corrupted PDF, DOCX, PPTX, and truncated PNG files without fabricating content", async () => {
    const corruptPdf = Buffer.from("%PDF-1.4\nthis is truncated garbage", "latin1");
    await expect(parsePdfBuffer(corruptPdf, "broken.pdf")).rejects.toSatisfy(
      (err: unknown) => err instanceof DocumentInputError && err.code === "CORRUPTED_FILE"
    );

    const corruptZip = Buffer.from("PK\x03\x04corrupted_zip_bytes", "latin1");
    await expect(parseDocxBuffer(corruptZip, "broken.docx")).rejects.toSatisfy(
      (err: unknown) => err instanceof DocumentInputError && err.code === "CORRUPTED_FILE"
    );
    await expect(parsePptxBuffer(corruptZip, "broken.pptx")).rejects.toSatisfy(
      (err: unknown) => err instanceof DocumentInputError && err.code === "CORRUPTED_FILE"
    );

    // Truncated PNG (missing IEND trailer)
    const validPng = createSyntheticPng(800, 600);
    const truncatedPng = validPng.subarray(0, validPng.length - 12);
    await expect(parseImageBuffer(truncatedPng, "truncated.png")).rejects.toSatisfy(
      (err: unknown) => err instanceof DocumentInputError && err.code === "CORRUPTED_FILE"
    );

    // Completely blank PDF must also halt before calling AI (zero fabrication)
    const blankPdf = createSyntheticPdf(["", ""]);
    const doc = await prisma.document.create({
      data: {
        title: "Blank PDF",
        originalFilename: "blank.pdf",
        mimeType: "application/pdf",
        type: "PDF",
        sizeBytes: blankPdf.length,
        storagePath: "pending",
        status: "UPLOADED",
      },
    });
    createdDocIds.push(doc.id);
    const storagePath = await saveOriginalFile(doc.id, ".pdf", blankPdf);
    await prisma.document.update({ where: { id: doc.id }, data: { storagePath } });

    const job = await createProcessingJob(doc.id);
    const aiSpy = vi.fn();
    const spyAi = new AiService({
      apiKey: "test",
      defaultModel: "gemini-2.5-flash",
      mockMode: false,
      defaultTimeoutMs: 5000,
      defaultMaxRetries: 0,
      transport: { mode: "live", generate: aiSpy },
      logSink: () => {},
    });

    const result = await executePipelineJob(job.id, { aiService: spyAi });
    expect(result.status).toBe("FAILED");
    expect(result.document.qualityRating).toBe("POOR");
    expect(aiSpy).not.toHaveBeenCalled();
  });
});
