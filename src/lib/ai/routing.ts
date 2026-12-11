import type { DocumentFormat } from "@/lib/upload-validation";
import type { AiRoutePath } from "@/lib/ai/types";

export type AttachmentStrategy = "none" | "original_file" | "embedded_assets";

export interface DocumentRouteDecision {
  routePath: AiRoutePath;
  attachmentStrategy: AttachmentStrategy;
  reason: string;
}

export interface DocumentRouteInput {
  type: DocumentFormat;
  requiresVisionOcr: boolean;
  sourceUnitTextLength?: number;
  embeddedAssetCount?: number;
}

/**
 * Determines whether a document should be processed through the fast text path
 * or the multimodal Gemini vision/OCR path.
 *
 * Rules:
 * - Images (PNG, JPG, WEBP) always take the vision path with the original file.
 * - Scanned PDFs (requiresVisionOcr=true) take the vision path with native PDF input.
 * - Image-only DOCX/PPTX flagged with requiresVisionOcr=true take the vision path
 *   using their extracted embedded images.
 * - Text-based PDFs, DOCX, and PPTX go through the text path.
 */
export function resolveDocumentAiRoute(input: DocumentRouteInput): DocumentRouteDecision {
  if (input.type === "IMAGE") {
    return {
      routePath: "vision",
      attachmentStrategy: "original_file",
      reason: "Image document routed to Gemini multimodal vision/OCR path.",
    };
  }

  if (input.type === "PDF" && input.requiresVisionOcr) {
    return {
      routePath: "vision",
      attachmentStrategy: "original_file",
      reason: "Scanned or low-text PDF routed to Gemini vision/OCR path with native PDF bytes.",
    };
  }

  if (
    (input.type === "DOCX" || input.type === "PPTX") &&
    input.requiresVisionOcr &&
    (input.embeddedAssetCount ?? 0) > 0
  ) {
    return {
      routePath: "vision",
      attachmentStrategy: "embedded_assets",
      reason: `Image-heavy ${input.type} with minimal text routed to Gemini vision/OCR path using extracted embedded images.`,
    };
  }

  return {
    routePath: "text",
    attachmentStrategy: "none",
    reason: `Text-based ${input.type} routed to structured text path.`,
  };
}
