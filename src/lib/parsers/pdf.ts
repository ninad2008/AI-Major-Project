import zlib from "node:zlib";
import {
  buildCorruptedFileDiagnostic,
  buildMixedLanguageDiagnostic,
  buildPartiallyEmptyDiagnostic,
  buildPasswordProtectedDiagnostic,
  buildScannedDocumentDiagnostic,
  computeQualityRating,
  detectMixedLanguageText,
  DocumentInputError,
  type DocumentDiagnostic,
} from "@/lib/document-quality";
import {
  countMeaningfulChars,
  countWords,
  type ExtractedEmbeddedImage,
  type ParsedDocumentResult,
  type ParsedSourceUnit,
  type ScanQuality,
} from "@/lib/parsers/types";

const MIN_CHARS_PER_DIGITAL_PAGE = 40;
const MIN_AVG_CHARS_FOR_DIGITAL_PDF = 60;
const MIN_TOTAL_CHARS_FOR_DIGITAL_PDF = 50;
const LOW_TEXT_PAGE_RATIO_THRESHOLD = 0.6;
const MAX_EXTRACTED_PDF_IMAGES = 24;

export interface PdfScanAssessment {
  requiresVisionOcr: boolean;
  scanQuality: ScanQuality;
  averageCharsPerPage: number;
  lowTextPageCount: number;
  ocrReason?: string;
}

export function evaluatePdfScanStatus(pageCharCounts: number[]): PdfScanAssessment {
  const pageCount = Math.max(pageCharCounts.length, 1);
  const totalChars = pageCharCounts.reduce((sum, count) => sum + count, 0);
  const averageCharsPerPage = Math.round((totalChars / pageCount) * 10) / 10;
  const lowTextPageCount = pageCharCounts.filter((c) => c < MIN_CHARS_PER_DIGITAL_PAGE).length;
  const lowTextRatio = lowTextPageCount / pageCount;

  const isLowTotal = totalChars < MIN_TOTAL_CHARS_FOR_DIGITAL_PDF;
  const isLowAverage = averageCharsPerPage < MIN_AVG_CHARS_FOR_DIGITAL_PDF;
  const isMostlyScannedPages = lowTextRatio >= LOW_TEXT_PAGE_RATIO_THRESHOLD;

  const requiresVisionOcr = isLowTotal || isLowAverage || isMostlyScannedPages;

  if (!requiresVisionOcr) {
    return {
      requiresVisionOcr: false,
      scanQuality: "HIGH",
      averageCharsPerPage,
      lowTextPageCount,
    };
  }

  const scanQuality: ScanQuality = averageCharsPerPage < 20 ? "LOW" : "MEDIUM";
  const ocrReason =
    totalChars === 0
      ? `Scanned PDF detected: no extractable text found across ${pageCount} ${pageCount === 1 ? "page" : "pages"}. Flagged for Gemini Vision/OCR.`
      : `Low extractable text detected (${averageCharsPerPage} chars/page avg; ${lowTextPageCount}/${pageCount} pages below threshold). Flagged for Gemini Vision/OCR.`;

  return {
    requiresVisionOcr: true,
    scanQuality,
    averageCharsPerPage,
    lowTextPageCount,
    ocrReason,
  };
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const lengthBuf = Buffer.alloc(4);
  lengthBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lengthBuf, typeBuf, data, crcBuf]);
}

function encodeRawPixelsToPng(
  data: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number
): Buffer | null {
  if (width <= 0 || height <= 0 || width > 4096 || height > 4096) return null;
  const pixelCount = width * height;
  const bytesPerPixel = data.length / pixelCount;
  if (bytesPerPixel !== 3 && bytesPerPixel !== 4 && bytesPerPixel !== 1) {
    return null;
  }

  const colorType = bytesPerPixel === 4 ? 6 : bytesPerPixel === 3 ? 2 : 0;
  const stride = width * bytesPerPixel;
  const raw = Buffer.alloc(height * (stride + 1));

  for (let row = 0; row < height; row += 1) {
    const destRowStart = row * (stride + 1);
    raw[destRowStart] = 0; // filter type 0 (None)
    const srcStart = row * stride;
    raw.set(data.subarray(srcStart, srcStart + stride), destRowStart + 1);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const compressed = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

interface TextItemLike {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
}

function reconstructPageText(items: TextItemLike[]): string {
  const lines: string[] = [];
  let currentLine = "";
  let lastY: number | null = null;

  for (const item of items) {
    const text = typeof item.str === "string" ? item.str : "";
    const y =
      Array.isArray(item.transform) && item.transform.length >= 6 ? item.transform[5] : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = text;
    } else if (currentLine && text && !currentLine.endsWith(" ") && !text.startsWith(" ")) {
      currentLine += ` ${text}`;
    } else {
      currentLine += text;
    }

    if (item.hasEOL) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = "";
      lastY = null;
    } else if (y !== null) {
      lastY = y;
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trim());
  }

  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function parsePdfBuffer(
  buffer: Buffer,
  originalFilename: string
): Promise<ParsedDocumentResult> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  let pdfDoc;
  try {
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    const errName = err instanceof Error ? err.name : "";
    const errMsg = err instanceof Error ? err.message : String(err ?? "");
    const rawHeader = buffer.toString("latin1");

    if (
      errName === "PasswordException" ||
      /password|encrypted|no password given/i.test(errMsg) ||
      /\/Encrypt\b/.test(rawHeader)
    ) {
      throw new DocumentInputError(buildPasswordProtectedDiagnostic(originalFilename));
    }

    throw new DocumentInputError(
      buildCorruptedFileDiagnostic(
        originalFilename,
        "PDF",
        errMsg || "invalid or truncated PDF structure"
      )
    );
  }

  try {
    const numPages = pdfDoc.numPages;
    if (numPages <= 0) {
      throw new DocumentInputError(
        buildCorruptedFileDiagnostic(originalFilename, "PDF", "PDF contains 0 readable pages")
      );
    }

    const units: ParsedSourceUnit[] = [];
    const embeddedImages: ExtractedEmbeddedImage[] = [];
    const pageCharCounts: number[] = [];
    const emptyPageNumbers: number[] = [];
    let detectedImageOperatorCount = 0;

    // Extract PDF metadata
    const metaResult = await pdfDoc.getMetadata().catch(() => null);
    const info = (metaResult?.info ?? {}) as Record<string, unknown>;

    const imageOps = new Set<number>([
      pdfjs.OPS.paintImageXObject,
      pdfjs.OPS.paintInlineImageXObject,
      pdfjs.OPS.paintImageMaskXObject,
      pdfjs.OPS.paintImageXObjectRepeat,
    ]);

    for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const pageText = reconstructPageText(textContent.items as TextItemLike[]);
      const meaningfulChars = countMeaningfulChars(pageText);
      pageCharCounts.push(meaningfulChars);

      let pageImageCount = 0;

      try {
        const opList = await page.getOperatorList();
        const seenNames = new Set<string>();

        for (let i = 0; i < opList.fnArray.length; i += 1) {
          const fn = opList.fnArray[i];
          if (!imageOps.has(fn)) continue;

          pageImageCount += 1;
          detectedImageOperatorCount += 1;

          if (embeddedImages.length >= MAX_EXTRACTED_PDF_IMAGES) continue;

          const args = opList.argsArray[i];
          if (fn === pdfjs.OPS.paintInlineImageXObject && args?.[0]?.data) {
            const inlineImg = args[0] as {
              data: Uint8Array | Uint8ClampedArray;
              width: number;
              height: number;
            };
            const png = encodeRawPixelsToPng(inlineImg.data, inlineImg.width, inlineImg.height);
            if (png) {
              embeddedImages.push({
                sourceUnitIndex: pageNumber,
                filename: `page-${pageNumber}-inline-${embeddedImages.length + 1}.png`,
                mimeType: "image/png",
                buffer: png,
                width: inlineImg.width,
                height: inlineImg.height,
              });
            }
          } else if (typeof args?.[0] === "string" && !seenNames.has(args[0])) {
            const imgName = args[0];
            seenNames.add(imgName);
            const imgObj = page.objs.has(imgName)
              ? (page.objs.get(imgName) as {
                  data?: Uint8Array | Uint8ClampedArray;
                  width?: number;
                  height?: number;
                } | null)
              : null;

            if (imgObj?.data && imgObj.width && imgObj.height) {
              const png = encodeRawPixelsToPng(imgObj.data, imgObj.width, imgObj.height);
              if (png) {
                embeddedImages.push({
                  sourceUnitIndex: pageNumber,
                  filename: `page-${pageNumber}-${imgName}.png`,
                  mimeType: "image/png",
                  buffer: png,
                  width: imgObj.width,
                  height: imgObj.height,
                });
              }
            }
          }
        }
      } catch {
        // Operator list inspection is best-effort; never fail PDF text extraction
      }

      if (meaningfulChars < 10 && pageImageCount === 0) {
        emptyPageNumbers.push(pageNumber);
      }

      units.push({
        unitIndex: pageNumber,
        unitLabel: `Page ${pageNumber}`,
        textContent: pageText,
        metadata: {
          width: Math.round(viewport.width),
          height: Math.round(viewport.height),
          meaningfulChars,
          wordCount: countWords(pageText),
          embeddedImageCount: pageImageCount,
          isLowTextPage: meaningfulChars < MIN_CHARS_PER_DIGITAL_PAGE,
          isEmptyPage: meaningfulChars < 10 && pageImageCount === 0,
        },
      });

      page.cleanup();
    }

    const scanAssessment = evaluatePdfScanStatus(pageCharCounts);
    const combinedText = units.map((u) => u.textContent).join("\n");

    const diagnostics: DocumentDiagnostic[] = [];
    const allPagesEmpty = emptyPageNumbers.length === numPages;

    if (allPagesEmpty) {
      diagnostics.push(
        buildPartiallyEmptyDiagnostic({
          unitWord: "page",
          emptyIndices: emptyPageNumbers,
          totalUnits: numPages,
          allEmpty: true,
        })
      );
    } else {
      if (scanAssessment.requiresVisionOcr) {
        diagnostics.push(
          buildScannedDocumentDiagnostic({
            pageCount: numPages,
            averageCharsPerPage: scanAssessment.averageCharsPerPage,
            lowTextPageCount: scanAssessment.lowTextPageCount,
          })
        );
      }

      if (emptyPageNumbers.length > 0) {
        diagnostics.push(
          buildPartiallyEmptyDiagnostic({
            unitWord: "page",
            emptyIndices: emptyPageNumbers,
            totalUnits: numPages,
            allEmpty: false,
          })
        );
      }
    }

    const mixedLang = detectMixedLanguageText(combinedText);
    if (mixedLang.isMixed) {
      diagnostics.push(buildMixedLanguageDiagnostic(mixedLang.detectedLabels));
    }

    const qualityRating = computeQualityRating(diagnostics, allPagesEmpty);

    const asCleanString = (val: unknown): string | undefined =>
      typeof val === "string" && val.trim().length > 0 ? val.trim() : undefined;

    return {
      type: "PDF",
      pageCount: numPages,
      requiresVisionOcr: scanAssessment.requiresVisionOcr && !allPagesEmpty,
      scanQuality: allPagesEmpty ? "LOW" : scanAssessment.scanQuality,
      qualityRating,
      diagnostics,
      units,
      embeddedImages,
      metadata: {
        title: asCleanString(info.Title) ?? originalFilename,
        author: asCleanString(info.Author),
        subject: asCleanString(info.Subject),
        creator: asCleanString(info.Creator) ?? asCleanString(info.Producer),
        createdAt: asCleanString(info.CreationDate),
        modifiedAt: asCleanString(info.ModDate),
        wordCount: countWords(combinedText),
        characterCount: countMeaningfulChars(combinedText),
        pageCount: numPages,
        embeddedImageCount: Math.max(embeddedImages.length, detectedImageOperatorCount),
        averageCharsPerPage: scanAssessment.averageCharsPerPage,
        lowTextPageCount: scanAssessment.lowTextPageCount,
        ...(emptyPageNumbers.length > 0 ? { emptyPageNumbers } : {}),
        ...(mixedLang.isMixed ? { detectedLanguages: mixedLang.detectedLabels } : {}),
        ...(scanAssessment.ocrReason ? { ocrReason: scanAssessment.ocrReason } : {}),
      },
    };
  } catch (err) {
    if (err instanceof DocumentInputError) throw err;
    throw new DocumentInputError(
      buildCorruptedFileDiagnostic(
        originalFilename,
        "PDF",
        err instanceof Error ? err.message : "unexpected PDF parsing failure"
      )
    );
  } finally {
    await loadingTask.destroy();
  }
}
