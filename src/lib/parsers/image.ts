import {
  buildBlurryOrRotatedImageDiagnostic,
  buildCorruptedFileDiagnostic,
  computeQualityRating,
  DocumentInputError,
  type DocumentDiagnostic,
} from "@/lib/document-quality";
import { inspectImageBuffer } from "@/lib/parsers/image-utils";
import type { ParsedDocumentResult, ScanQuality } from "@/lib/parsers/types";

function assessImageResolution(width?: number, height?: number): ScanQuality {
  if (!width || !height) return "LOW";
  const minSide = Math.min(width, height);
  const totalPixels = width * height;

  if (minSide < 600 || totalPixels < 400_000) {
    return "LOW";
  }
  if (minSide < 1000 || totalPixels < 1_200_000) {
    return "MEDIUM";
  }
  return "HIGH";
}

export async function parseImageBuffer(
  buffer: Buffer,
  originalFilename: string
): Promise<ParsedDocumentResult> {
  const inspected = inspectImageBuffer(buffer, originalFilename);

  if (inspected.isCorrupted || !inspected.width || !inspected.height) {
    throw new DocumentInputError(
      buildCorruptedFileDiagnostic(
        originalFilename,
        "image",
        inspected.corruptionReason ?? "damaged or truncated image payload"
      )
    );
  }

  const scanQuality = assessImageResolution(inspected.width, inspected.height);
  const isLowResOrBlurry = scanQuality === "LOW";
  const rotationDegrees = inspected.rotationDegrees;

  const diagnostics: DocumentDiagnostic[] = [];
  if (isLowResOrBlurry || rotationDegrees !== 0) {
    diagnostics.push(
      buildBlurryOrRotatedImageDiagnostic({
        isLowResOrBlurry,
        rotationDegrees,
        width: inspected.width,
        height: inspected.height,
      })
    );
  }

  const qualityRating = computeQualityRating(diagnostics, isLowResOrBlurry);

  const resolutionLabel = `${inspected.width}×${inspected.height}px`;
  const ocrReason =
    scanQuality === "LOW"
      ? `Image upload (${resolutionLabel}) flagged for Gemini Vision/OCR — low resolution may affect fine print.`
      : rotationDegrees !== 0
        ? `Rotated image (${rotationDegrees}°, ${resolutionLabel}) flagged for Gemini Vision/OCR.`
        : `Image upload (${resolutionLabel}) flagged for Gemini Vision/OCR multimodal extraction.`;

  return {
    type: "IMAGE",
    pageCount: 1,
    requiresVisionOcr: true,
    scanQuality,
    qualityRating,
    diagnostics,
    units: [
      {
        unitIndex: 1,
        unitLabel: "Image 1",
        textContent: "",
        metadata: {
          mimeType: inspected.mimeType,
          width: inspected.width,
          height: inspected.height,
          rotationDegrees,
          requiresVisionOcr: true,
        },
      },
    ],
    embeddedImages: [],
    metadata: {
      title: originalFilename,
      wordCount: 0,
      characterCount: 0,
      pageCount: 1,
      embeddedImageCount: 0,
      width: inspected.width,
      height: inspected.height,
      rotationDegrees,
      mimeType: inspected.mimeType,
      ocrReason,
    },
  };
}
