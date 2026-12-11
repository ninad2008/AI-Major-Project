import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_SIZE_BYTES,
  validateFileMetadata,
  verifyMagicBytes,
} from "@/lib/upload-validation";
import { parseDocumentBuffer } from "@/lib/parsers";
import { evaluatePdfScanStatus, parsePdfBuffer } from "@/lib/parsers/pdf";
import { parseDocxBuffer } from "@/lib/parsers/docx";
import { parsePptxBuffer } from "@/lib/parsers/pptx";
import { parseImageBuffer } from "@/lib/parsers/image";
import {
  createSampleDocx,
  createSamplePptx,
  createScannedImagePdf,
  createSyntheticJpeg,
  createSyntheticPng,
  createSyntheticWebp,
  createTextPdf,
} from "@/lib/parsers/__tests__/fixtures";

describe("upload-validation", () => {
  it("accepts supported file types within 20MB", () => {
    const pdf = validateFileMetadata({
      name: "Organic_Chem_Ch4.pdf",
      size: 2_500_000,
      type: "application/pdf",
    });
    expect(pdf.ok).toBe(true);
    if (pdf.ok) {
      expect(pdf.format).toBe("PDF");
      expect(pdf.extension).toBe(".pdf");
    }

    const webp = validateFileMetadata({
      name: "whiteboard.webp",
      size: 1_000_000,
      type: "image/webp",
    });
    expect(webp.ok).toBe(true);
    if (webp.ok) {
      expect(webp.format).toBe("IMAGE");
    }
  });

  it("rejects files over 20MB and unsupported extensions", () => {
    const tooLarge = validateFileMetadata({
      name: "huge_textbook.pdf",
      size: MAX_UPLOAD_SIZE_BYTES + 1,
      type: "application/pdf",
    });
    expect(tooLarge.ok).toBe(false);

    const unsupported = validateFileMetadata({
      name: "archive.zip",
      size: 5000,
      type: "application/zip",
    });
    expect(unsupported.ok).toBe(false);
  });

  it("detects spoofed magic bytes", () => {
    const fakePdf = Buffer.from("<html>not a pdf</html>", "utf8");
    expect(verifyMagicBytes(fakePdf, "PDF", ".pdf").ok).toBe(false);

    const realPng = createSyntheticPng(100, 100);
    expect(verifyMagicBytes(realPng, "IMAGE", ".png").ok).toBe(true);
    expect(verifyMagicBytes(realPng, "IMAGE", ".jpg").ok).toBe(false);

    const realJpeg = createSyntheticJpeg(200, 150);
    expect(verifyMagicBytes(realJpeg, "IMAGE", ".jpg").ok).toBe(true);

    const realWebp = createSyntheticWebp(640, 480);
    expect(verifyMagicBytes(realWebp, "IMAGE", ".webp").ok).toBe(true);
  });
});

describe("PDF parser & scanned PDF detection", () => {
  it("extracts text per page and metadata from a digital multi-page PDF without flagging OCR", async () => {
    const pdfBuffer = createTextPdf(
      [
        [
          "Cellular Respiration and Oxidative Phosphorylation",
          "Electrons donated by NADH and FADH2 travel across the inner mitochondrial membrane.",
          "The resulting proton motive force drives ATP synthesis through ATP synthase.",
        ],
        [
          "Glycolysis yields a net of 2 ATP and 2 NADH per glucose molecule in the cytosol.",
          "Pyruvate is then transported into the mitochondrial matrix to form acetyl-CoA.",
        ],
      ],
      {
        title: "BIO 204 Bioenergetics",
        author: "Prof. Ada Lovelace",
        subject: "Biochemistry",
      }
    );

    const result = await parsePdfBuffer(pdfBuffer, "bioenergetics.pdf");

    expect(result.type).toBe("PDF");
    expect(result.pageCount).toBe(2);
    expect(result.units).toHaveLength(2);
    expect(result.units[0].unitLabel).toBe("Page 1");
    expect(result.units[0].textContent).toContain("Oxidative Phosphorylation");
    expect(result.units[1].unitLabel).toBe("Page 2");
    expect(result.units[1].textContent).toContain("Glycolysis yields a net of 2 ATP");
    expect(result.requiresVisionOcr).toBe(false);
    expect(result.scanQuality).toBe("HIGH");
    expect(result.metadata.title).toBe("BIO 204 Bioenergetics");
    expect(result.metadata.author).toBe("Prof. Ada Lovelace");
    expect(result.metadata.wordCount).toBeGreaterThan(25);
  });

  it("flags scanned/image-only PDFs with little or no text for the vision/OCR path", async () => {
    const scannedPdf = createScannedImagePdf(3);
    const result = await parsePdfBuffer(scannedPdf, "scanned-notes.pdf");

    expect(result.pageCount).toBe(3);
    expect(result.requiresVisionOcr).toBe(true);
    expect(result.scanQuality).toBe("LOW");
    expect(result.metadata.ocrReason).toMatch(/Scanned PDF|Vision\/OCR/i);
    expect(result.metadata.embeddedImageCount).toBeGreaterThanOrEqual(3);
    expect(result.embeddedImages.length).toBeGreaterThanOrEqual(1);
    expect(result.embeddedImages[0].mimeType).toBe("image/png");
  });

  it("evaluates mixed low-text pages accurately via evaluatePdfScanStatus", () => {
    const digital = evaluatePdfScanStatus([850, 920, 740]);
    expect(digital.requiresVisionOcr).toBe(false);
    expect(digital.scanQuality).toBe("HIGH");

    const sparseOcr = evaluatePdfScanStatus([25, 30, 20]);
    expect(sparseOcr.requiresVisionOcr).toBe(true);
    expect(sparseOcr.scanQuality).toBe("MEDIUM");

    const pureScan = evaluatePdfScanStatus([0, 0, 5]);
    expect(pureScan.requiresVisionOcr).toBe(true);
    expect(pureScan.scanQuality).toBe("LOW");
  });
});

describe("DOCX parser", () => {
  it("extracts structured sections, HTML, OOXML metadata, and embedded images", async () => {
    const docxBuffer = await createSampleDocx({
      title: "Thermodynamics Lab Manual",
      author: "Dr. Marie Curie",
      heading: "Gibbs Free Energy",
      paragraphs: [
        "At constant temperature and pressure, spontaneous reactions proceed with negative delta G.",
        "Enthalpy and entropy compete according to the relation delta G equals delta H minus T delta S.",
      ],
      includeImage: true,
    });

    const result = await parseDocxBuffer(docxBuffer, "thermo-lab.docx");

    expect(result.type).toBe("DOCX");
    expect(result.requiresVisionOcr).toBe(false);
    expect(result.units.length).toBeGreaterThanOrEqual(1);
    expect(result.units[0].textContent).toContain("Gibbs Free Energy");
    expect(result.units[0].textContent).toContain("spontaneous reactions");
    expect(result.units[0].htmlContent).toContain("data-anchor=");
    expect(result.metadata.title).toBe("Thermodynamics Lab Manual");
    expect(result.metadata.author).toBe("Dr. Marie Curie");
    expect(result.embeddedImages).toHaveLength(1);
    expect(result.embeddedImages[0].filename).toBe("diagram1.png");
    expect(result.embeddedImages[0].width).toBe(320);
    expect(result.embeddedImages[0].height).toBe(180);
  });
});

describe("PPTX parser", () => {
  it("extracts slides in numeric order, speaker notes, metadata, and slide-linked embedded images", async () => {
    const pptxBuffer = await createSamplePptx({
      title: "Monetary Policy Deck",
      author: "Prof. John Keynes",
      slides: [
        {
          slideNumber: 10,
          lines: ["Summary and Exam Review", "Review Taylor Rule assumptions before Friday."],
        },
        {
          slideNumber: 1,
          lines: ["Open Market Operations", "Central banks buy bonds to expand reserves."],
          notes: "Remind students of inverse relationship between bond prices and yields.",
          imageName: "yield-curve.png",
        },
        {
          slideNumber: 2,
          lines: [
            "Phillips Curve Trade-off",
            "Short-run inverse link between inflation and unemployment.",
          ],
        },
      ],
    });

    const result = await parsePptxBuffer(pptxBuffer, "monetary-policy.pptx");

    expect(result.type).toBe("PPTX");
    expect(result.pageCount).toBe(3);
    expect(result.units).toHaveLength(3);
    // Natural numeric sorting: slide 1 -> slide 2 -> slide 10
    expect(result.units[0].textContent).toContain("Open Market Operations");
    expect(result.units[0].textContent).toContain("inverse relationship between bond prices");
    expect(result.units[1].textContent).toContain("Phillips Curve Trade-off");
    expect(result.units[2].textContent).toContain("Summary and Exam Review");

    expect(result.metadata.title).toBe("Monetary Policy Deck");
    expect(result.metadata.author).toBe("Prof. John Keynes");
    expect(result.embeddedImages).toHaveLength(1);
    expect(result.embeddedImages[0].filename).toBe("yield-curve.png");
    expect(result.embeddedImages[0].sourceUnitIndex).toBe(1);
    expect(result.embeddedImages[0].width).toBe(400);
    expect(result.embeddedImages[0].height).toBe(240);
  });
});

describe("Image parser & dispatcher", () => {
  it("extracts PNG, JPEG, and WEBP dimensions and flags images for vision/OCR", async () => {
    const hiResPng = createSyntheticPng(1600, 1200);
    const pngRes = await parseDocumentBuffer(hiResPng, "IMAGE", "board-photo.png");
    expect(pngRes.requiresVisionOcr).toBe(true);
    expect(pngRes.scanQuality).toBe("HIGH");
    expect(pngRes.metadata.width).toBe(1600);
    expect(pngRes.metadata.height).toBe(1200);

    const lowResJpeg = createSyntheticJpeg(420, 300);
    const jpgRes = await parseImageBuffer(lowResJpeg, "blurry-scan.jpg");
    expect(jpgRes.requiresVisionOcr).toBe(true);
    expect(jpgRes.scanQuality).toBe("LOW");
    expect(jpgRes.metadata.width).toBe(420);
    expect(jpgRes.metadata.height).toBe(300);

    const medWebp = createSyntheticWebp(1024, 768);
    const webpRes = await parseImageBuffer(medWebp, "textbook-page.webp");
    expect(webpRes.requiresVisionOcr).toBe(true);
    expect(webpRes.scanQuality).toBe("MEDIUM");
    expect(webpRes.metadata.width).toBe(1024);
    expect(webpRes.metadata.height).toBe(768);
  });
});
