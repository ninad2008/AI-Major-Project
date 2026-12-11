import path from "node:path";
import JSZip from "jszip";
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
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  trimValues: false,
});

function collectParagraphTexts(node: unknown, out: string[]): void {
  if (!node || typeof node !== "object") return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectParagraphTexts(item, out);
    }
    return;
  }

  const record = node as Record<string, unknown>;

  // Paragraph node <a:p>
  if ("p" in record) {
    const paragraphs = Array.isArray(record.p) ? record.p : [record.p];
    for (const paragraph of paragraphs) {
      const runs: string[] = [];
      collectTextRuns(paragraph, runs);
      const line = runs.join("").replace(/\s+/g, " ").trim();
      if (line) {
        out.push(line);
      }
    }
  }

  for (const [key, value] of Object.entries(record)) {
    if (key === "p" || key.startsWith("@_")) continue;
    collectParagraphTexts(value, out);
  }
}

function collectTextRuns(node: unknown, runs: string[]): void {
  if (typeof node === "string" || typeof node === "number") {
    runs.push(String(node));
    return;
  }
  if (!node || typeof node !== "object") return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectTextRuns(item, runs);
    }
    return;
  }

  const record = node as Record<string, unknown>;
  if ("t" in record) {
    const tVal = record.t;
    if (typeof tVal === "string" || typeof tVal === "number") {
      runs.push(String(tVal));
    } else if (tVal && typeof tVal === "object" && "#text" in tVal) {
      const text = (tVal as { "#text"?: unknown })["#text"];
      if (text !== undefined && text !== null) {
        runs.push(String(text));
      }
    }
  }

  if ("br" in record) {
    runs.push("\n");
  }

  for (const [key, value] of Object.entries(record)) {
    if (key === "t" || key === "br" || key.startsWith("@_")) continue;
    collectTextRuns(value, runs);
  }
}

function extractCoreProps(coreXml?: string, appXml?: string) {
  const result: {
    title?: string;
    author?: string;
    subject?: string;
    creator?: string;
    createdAt?: string;
    modifiedAt?: string;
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
      result.title = readText(props.title);
      result.author = readText(props.creator);
      result.subject = readText(props.subject);
      result.createdAt = readText(props.created);
      result.modifiedAt = readText(props.modified);
    } catch {
      // Optional metadata
    }
  }

  if (appXml) {
    try {
      const parsed = xmlParser.parse(appXml);
      const props = parsed?.Properties ?? {};
      result.creator = readText(props.Application);
    } catch {
      // Optional metadata
    }
  }

  return result;
}

interface SlideRelInfo {
  notesPath?: string;
  mediaPaths: string[];
}

function parseSlideRelationships(relsXml?: string): SlideRelInfo {
  const info: SlideRelInfo = { mediaPaths: [] };
  if (!relsXml) return info;

  try {
    const parsed = xmlParser.parse(relsXml);
    const rawRels = parsed?.Relationships?.Relationship;
    const rels = Array.isArray(rawRels) ? rawRels : rawRels ? [rawRels] : [];

    for (const rel of rels) {
      const type = String(rel?.["@_Type"] ?? "");
      const target = String(rel?.["@_Target"] ?? "");
      if (!target) continue;

      const resolved = path.posix.normalize(path.posix.join("ppt/slides", target));

      if (type.includes("notesSlide")) {
        info.notesPath = resolved;
      } else if (type.includes("/image") && resolved.startsWith("ppt/media/")) {
        info.mediaPaths.push(resolved);
      }
    }
  } catch {
    // Ignore malformed rels
  }

  return info;
}

export async function parsePptxBuffer(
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
        "PPTX",
        err instanceof Error ? err.message : "corrupted ZIP container"
      )
    );
  }

  const slideEntries = Object.values(zip.files)
    .filter((file) => !file.dir && /^ppt\/slides\/slide\d+\.xml$/i.test(file.name))
    .map((file) => {
      const match = file.name.match(/slide(\d+)\.xml$/i);
      return {
        file,
        slideNumber: match ? Number(match[1]) : 0,
      };
    })
    .sort((a, b) => a.slideNumber - b.slideNumber);

  if (slideEntries.length === 0) {
    throw new DocumentInputError(
      buildCorruptedFileDiagnostic(originalFilename, "PPTX", "no valid slides found in ppt/slides/")
    );
  }

  const [coreXml, appXml] = await Promise.all([
    zip.file("docProps/core.xml")?.async("string"),
    zip.file("docProps/app.xml")?.async("string"),
  ]);

  const docMeta = extractCoreProps(coreXml, appXml);
  const units: ParsedSourceUnit[] = [];
  const embeddedImages: ExtractedEmbeddedImage[] = [];
  const extractedMediaSet = new Set<string>();
  const emptySlideNumbers: number[] = [];

  for (let idx = 0; idx < slideEntries.length; idx += 1) {
    const entry = slideEntries[idx];
    const unitIndex = idx + 1;
    const slideXml = await entry.file.async("string");
    const parsedSlide = xmlParser.parse(slideXml);

    const paragraphs: string[] = [];
    collectParagraphTexts(parsedSlide, paragraphs);

    const relsPath = `ppt/slides/_rels/${path.posix.basename(entry.file.name)}.rels`;
    const relsXml = await zip.file(relsPath)?.async("string");
    const relInfo = parseSlideRelationships(relsXml);

    let speakerNotes = "";
    if (relInfo.notesPath && zip.file(relInfo.notesPath)) {
      const notesXml = await zip.file(relInfo.notesPath)!.async("string");
      const parsedNotes = xmlParser.parse(notesXml);
      const noteLines: string[] = [];
      collectParagraphTexts(parsedNotes, noteLines);
      // Filter standalone slide number placeholders from speaker notes
      speakerNotes = noteLines
        .filter((line) => line !== String(entry.slideNumber) && line !== String(unitIndex))
        .join("\n")
        .trim();
    }

    // Extract images linked to this slide
    let slideImageCount = 0;
    for (const mediaPath of relInfo.mediaPaths) {
      const mediaFile = zip.file(mediaPath);
      if (!mediaFile) continue;
      slideImageCount += 1;

      if (extractedMediaSet.has(mediaPath)) continue;
      extractedMediaSet.add(mediaPath);

      const imgBuffer = await mediaFile.async("nodebuffer");
      if (imgBuffer.length === 0) continue;
      const filename = path.posix.basename(mediaPath);
      const inspected = inspectImageBuffer(imgBuffer, filename);
      if (!isSupportedRasterMime(inspected.mimeType)) continue;

      embeddedImages.push({
        sourceUnitIndex: unitIndex,
        filename,
        mimeType: inspected.mimeType,
        buffer: imgBuffer,
        width: inspected.width,
        height: inspected.height,
      });
    }

    const slideTitle = paragraphs[0]?.slice(0, 120);
    const combinedSlideText = [
      paragraphs.join("\n"),
      speakerNotes ? `\n[Speaker Notes]\n${speakerNotes}` : "",
    ]
      .join("")
      .trim();

    if (countMeaningfulChars(combinedSlideText) < 5 && slideImageCount === 0) {
      emptySlideNumbers.push(unitIndex);
    }

    units.push({
      unitIndex,
      unitLabel: slideTitle ? `Slide ${unitIndex}: ${slideTitle}` : `Slide ${unitIndex}`,
      textContent: combinedSlideText,
      metadata: {
        slideNumber: unitIndex,
        title: slideTitle,
        speakerNotes: speakerNotes || undefined,
        wordCount: countWords(combinedSlideText),
        embeddedImageCount: slideImageCount,
      },
    });
  }

  // Also capture any remaining unreferenced raster images in ppt/media/*
  const extraMedia = Object.values(zip.files)
    .filter(
      (file) => !file.dir && file.name.startsWith("ppt/media/") && !extractedMediaSet.has(file.name)
    )
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  for (const mediaFile of extraMedia) {
    const imgBuffer = await mediaFile.async("nodebuffer");
    if (imgBuffer.length === 0) continue;
    const filename = path.posix.basename(mediaFile.name);
    const inspected = inspectImageBuffer(imgBuffer, filename);
    if (!isSupportedRasterMime(inspected.mimeType)) continue;

    embeddedImages.push({
      filename,
      mimeType: inspected.mimeType,
      buffer: imgBuffer,
      width: inspected.width,
      height: inspected.height,
    });
  }

  const fullText = units.map((u) => u.textContent).join("\n\n");
  const totalMeaningfulChars = countMeaningfulChars(fullText);
  const requiresVisionOcr = totalMeaningfulChars < 40 && embeddedImages.length > 0;
  const allSlidesEmpty = emptySlideNumbers.length === units.length && embeddedImages.length === 0;

  const diagnostics: DocumentDiagnostic[] = [];
  if (allSlidesEmpty) {
    diagnostics.push(
      buildPartiallyEmptyDiagnostic({
        unitWord: "slide",
        emptyIndices: emptySlideNumbers,
        totalUnits: units.length,
        allEmpty: true,
      })
    );
  } else {
    if (requiresVisionOcr) {
      diagnostics.push(
        buildScannedDocumentDiagnostic({
          pageCount: units.length,
          averageCharsPerPage: Math.round((totalMeaningfulChars / units.length) * 10) / 10,
          lowTextPageCount: units.length,
        })
      );
    }
    if (emptySlideNumbers.length > 0) {
      diagnostics.push(
        buildPartiallyEmptyDiagnostic({
          unitWord: "slide",
          emptyIndices: emptySlideNumbers,
          totalUnits: units.length,
          allEmpty: false,
        })
      );
    }
  }

  const mixedLang = detectMixedLanguageText(fullText);
  if (mixedLang.isMixed) {
    diagnostics.push(buildMixedLanguageDiagnostic(mixedLang.detectedLabels));
  }

  const qualityRating = computeQualityRating(diagnostics, allSlidesEmpty);

  return {
    type: "PPTX",
    pageCount: units.length,
    requiresVisionOcr,
    scanQuality: allSlidesEmpty ? "LOW" : requiresVisionOcr ? "MEDIUM" : "HIGH",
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
      pageCount: units.length,
      slideCount: units.length,
      embeddedImageCount: embeddedImages.length,
      ...(emptySlideNumbers.length > 0 ? { emptySlideNumbers } : {}),
      ...(mixedLang.isMixed ? { detectedLanguages: mixedLang.detectedLabels } : {}),
      ...(requiresVisionOcr
        ? {
            ocrReason:
              "Presentation slides contain mostly images with minimal text. Flagged for Gemini Vision/OCR.",
          }
        : {}),
    },
  };
}
