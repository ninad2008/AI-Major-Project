import path from "node:path";
import JSZip from "jszip";
import mammoth from "mammoth";
import { XMLParser } from "fast-xml-parser";
import {
  buildCorruptedFileDiagnostic,
  buildMixedLanguageDiagnostic,
  buildPartiallyEmptyDiagnostic,
  buildScannedDocumentDiagnostic,
  computeQualityRating,
  detectMixedLanguageText,
  DocumentInputError,
  type DocumentDiagnostic,
} from "@/lib/document-quality";
import { inspectImageBuffer, isSupportedRasterMime } from "@/lib/parsers/image-utils";
import {
  countMeaningfulChars,
  countWords,
  type ExtractedEmbeddedImage,
  type ParsedDocumentResult,
  type ParsedSourceUnit,
} from "@/lib/parsers/types";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  trimValues: true,
});

const TARGET_CHARS_PER_SECTION = 2400;

function extractCoreMetadata(coreXml?: string, appXml?: string) {
  const metadata: {
    title?: string;
    author?: string;
    subject?: string;
    creator?: string;
    createdAt?: string;
    modifiedAt?: string;
    reportedPages?: number;
  } = {};

  const readText = (node: unknown): string | undefined => {
    if (typeof node === "string" && node.trim()) return node.trim();
    if (node && typeof node === "object" && "#text" in node) {
      const val = (node as { "#text"?: unknown })["#text"];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
    return undefined;
  };

  if (coreXml) {
    try {
      const parsed = xmlParser.parse(coreXml);
      const props = parsed?.coreProperties ?? {};
      metadata.title = readText(props.title);
      metadata.author = readText(props.creator);
      metadata.subject = readText(props.subject);
      metadata.createdAt = readText(props.created);
      metadata.modifiedAt = readText(props.modified);
    } catch {
      // Ignore malformed optional metadata XML
    }
  }

  if (appXml) {
    try {
      const parsed = xmlParser.parse(appXml);
      const props = parsed?.Properties ?? {};
      metadata.creator = readText(props.Application);
      const pages = Number(props.Pages);
      if (Number.isFinite(pages) && pages > 0) {
        metadata.reportedPages = pages;
      }
    } catch {
      // Ignore malformed optional app XML
    }
  }

  return metadata;
}

function splitHtmlIntoStudyUnits(html: string, rawText: string): ParsedSourceUnit[] {
  // Split top-level block elements (<h1..h6>, <p>, <table>, <ul>, <ol>)
  const blockMatches = html.match(/<(h[1-6]|p|table|ul|ol)\b[^>]*>[\s\S]*?<\/\1>/gi);

  if (!blockMatches || blockMatches.length === 0) {
    const cleanText = rawText.trim();
    return [
      {
        unitIndex: 1,
        unitLabel: "Section 1",
        textContent: cleanText,
        htmlContent: html || undefined,
        metadata: {
          wordCount: countWords(cleanText),
          paragraphCount: cleanText ? cleanText.split(/\n+/).length : 0,
        },
      },
    ];
  }

  const units: ParsedSourceUnit[] = [];
  let currentBlocks: string[] = [];
  let currentHeading: string | undefined;
  let currentCharCount = 0;

  const stripTags = (fragment: string) =>
    fragment
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();

  const flushUnit = () => {
    if (currentBlocks.length === 0) return;
    const unitIndex = units.length + 1;
    const htmlContent = currentBlocks.join("\n");
    const textContent = currentBlocks.map(stripTags).filter(Boolean).join("\n\n");
    units.push({
      unitIndex,
      unitLabel: currentHeading
        ? `Section ${unitIndex}: ${currentHeading}`
        : `Section ${unitIndex}`,
      textContent,
      htmlContent,
      metadata: {
        heading: currentHeading,
        blockCount: currentBlocks.length,
        wordCount: countWords(textContent),
      },
    });
    currentBlocks = [];
    currentHeading = undefined;
    currentCharCount = 0;
  };

  for (const block of blockMatches) {
    const isHeading = /^<h[1-3]\b/i.test(block);
    const plain = stripTags(block);
    if (!plain) continue;

    if (isHeading && currentBlocks.length > 0 && currentCharCount > 200) {
      flushUnit();
    } else if (!isHeading && currentCharCount >= TARGET_CHARS_PER_SECTION) {
      flushUnit();
    }

    if (isHeading && !currentHeading) {
      currentHeading = plain.slice(0, 80);
    }

    const blockIdx = currentBlocks.length + 1;
    const anchoredBlock = block.replace(/^<([a-z0-9]+)/i, `<$1 data-anchor="p-${blockIdx}"`);
    currentBlocks.push(anchoredBlock);
    currentCharCount += plain.length;
  }

  flushUnit();
  return units;
}

export async function parseDocxBuffer(
  buffer: Buffer,
  originalFilename: string
): Promise<ParsedDocumentResult> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch (err) {
    throw new DocumentInputError(
      buildCorruptedFileDiagnostic(
        originalFilename,
        "DOCX",
        err instanceof Error ? err.message : "corrupted ZIP container"
      )
    );
  }

  if (!zip.file("word/document.xml")) {
    throw new DocumentInputError(
      buildCorruptedFileDiagnostic(
        originalFilename,
        "DOCX",
        "missing word/document.xml inside archive"
      )
    );
  }

  let coreXml: string | undefined;
  let appXml: string | undefined;
  let htmlResult: { value: string };
  let rawResult: { value: string };

  try {
    [coreXml, appXml, htmlResult, rawResult] = await Promise.all([
      zip.file("docProps/core.xml")?.async("string"),
      zip.file("docProps/app.xml")?.async("string"),
      mammoth.convertToHtml(
        { buffer },
        {
          convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
        }
      ),
      mammoth.extractRawText({ buffer }),
    ]);
  } catch (err) {
    throw new DocumentInputError(
      buildCorruptedFileDiagnostic(
        originalFilename,
        "DOCX",
        err instanceof Error ? err.message : "corrupted Word XML content"
      )
    );
  }

  const docMeta = extractCoreMetadata(coreXml, appXml);

  // Extract embedded media files from word/media/*
  const embeddedImages: ExtractedEmbeddedImage[] = [];
  const mediaFiles = Object.values(zip.files)
    .filter((file) => !file.dir && file.name.startsWith("word/media/"))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  for (const media of mediaFiles) {
    const imgBuffer = await media.async("nodebuffer");
    if (imgBuffer.length === 0) continue;
    const filename = path.basename(media.name);
    const inspected = inspectImageBuffer(imgBuffer, filename);
    if (!isSupportedRasterMime(inspected.mimeType)) continue;

    embeddedImages.push({
      sourceUnitIndex: 1,
      filename,
      mimeType: inspected.mimeType,
      buffer: imgBuffer,
      width: inspected.width,
      height: inspected.height,
    });
  }

  const units = splitHtmlIntoStudyUnits(htmlResult.value, rawResult.value);
  const fullText = units.map((u) => u.textContent).join("\n\n");
  const totalMeaningfulChars = countMeaningfulChars(fullText);

  const diagnostics: DocumentDiagnostic[] = [];
  const requiresVisionOcr = totalMeaningfulChars < 30 && embeddedImages.length > 0;
  const allEmpty = totalMeaningfulChars < 10 && embeddedImages.length === 0;

  if (allEmpty) {
    diagnostics.push(
      buildPartiallyEmptyDiagnostic({
        unitWord: "section",
        emptyIndices: units.map((u) => u.unitIndex),
        totalUnits: Math.max(units.length, 1),
        allEmpty: true,
      })
    );
  } else if (requiresVisionOcr) {
    diagnostics.push(
      buildScannedDocumentDiagnostic({
        pageCount: docMeta.reportedPages ?? units.length,
        averageCharsPerPage: totalMeaningfulChars,
        lowTextPageCount: units.length,
      })
    );
  }

  const mixedLang = detectMixedLanguageText(fullText);
  if (mixedLang.isMixed) {
    diagnostics.push(buildMixedLanguageDiagnostic(mixedLang.detectedLabels));
  }

  const qualityRating = computeQualityRating(diagnostics, allEmpty);

  return {
    type: "DOCX",
    pageCount: docMeta.reportedPages ?? units.length,
    requiresVisionOcr,
    scanQuality: allEmpty ? "LOW" : requiresVisionOcr ? "MEDIUM" : "HIGH",
    qualityRating,
    diagnostics,
    units,
    embeddedImages,
    metadata: {
      title: docMeta.title ?? originalFilename,
      author: docMeta.author,
      subject: docMeta.subject,
      creator: docMeta.creator,
      createdAt: docMeta.createdAt,
      modifiedAt: docMeta.modifiedAt,
      wordCount: countWords(fullText),
      characterCount: totalMeaningfulChars,
      pageCount: docMeta.reportedPages ?? units.length,
      sectionCount: units.length,
      embeddedImageCount: embeddedImages.length,
      ...(mixedLang.isMixed ? { detectedLanguages: mixedLang.detectedLabels } : {}),
      ...(requiresVisionOcr
        ? {
            ocrReason:
              "DOCX contains embedded images with almost no body text. Flagged for Gemini Vision/OCR.",
          }
        : {}),
    },
  };
}
