import type { DocumentFormat } from "@/lib/upload-validation";
import { parsePdfBuffer } from "@/lib/parsers/pdf";
import { parseDocxBuffer } from "@/lib/parsers/docx";
import { parsePptxBuffer } from "@/lib/parsers/pptx";
import { parseImageBuffer } from "@/lib/parsers/image";
import type { ParsedDocumentResult } from "@/lib/parsers/types";

export type {
  ExtractedEmbeddedImage,
  ParsedDocumentMetadata,
  ParsedDocumentResult,
  ParsedSourceUnit,
  ScanQuality,
} from "@/lib/parsers/types";

export async function parseDocumentBuffer(
  buffer: Buffer,
  format: DocumentFormat,
  originalFilename: string
): Promise<ParsedDocumentResult> {
  switch (format) {
    case "PDF":
      return parsePdfBuffer(buffer, originalFilename);
    case "DOCX":
      return parseDocxBuffer(buffer, originalFilename);
    case "PPTX":
      return parsePptxBuffer(buffer, originalFilename);
    case "IMAGE":
      return parseImageBuffer(buffer, originalFilename);
    default: {
      const exhaustive: never = format;
      throw new Error(`Unsupported document format: ${String(exhaustive)}`);
    }
  }
}
