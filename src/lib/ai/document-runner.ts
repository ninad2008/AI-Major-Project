import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { readStoredFile } from "@/lib/storage";
import { resolveDocumentAiRoute, type DocumentRouteDecision } from "@/lib/ai/routing";
import type { AiGenerateRequest, AiGenerateResult, AiMediaAttachment } from "@/lib/ai/types";
import { getAiService } from "@/lib/ai/server-singleton";

const MAX_VISION_EMBEDDED_ASSETS = 12;

export interface PreparedDocumentAiPayload {
  documentId: string;
  title: string;
  originalFilename: string;
  route: DocumentRouteDecision;
  sourceContextText: string;
  attachments: AiMediaAttachment[];
}

export async function prepareDocumentAiPayload(
  documentId: string
): Promise<PreparedDocumentAiPayload> {
  const doc = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      sourceUnits: { orderBy: { unitIndex: "asc" } },
      embeddedAssets: { orderBy: { createdAt: "asc" }, take: MAX_VISION_EMBEDDED_ASSETS },
    },
  });

  if (!doc) {
    throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
  }

  const sourceContextText = doc.sourceUnits
    .map((unit) => {
      const content = unit.textContent.trim();
      return content ? `=== ${unit.unitLabel} (Unit #${unit.unitIndex}) ===\n${content}` : "";
    })
    .filter(Boolean)
    .join("\n\n");

  const route = resolveDocumentAiRoute({
    type: doc.type,
    requiresVisionOcr: doc.requiresVisionOcr,
    sourceUnitTextLength: sourceContextText.length,
    embeddedAssetCount: doc.embeddedAssets.length,
  });

  const attachments: AiMediaAttachment[] = [];

  if (route.attachmentStrategy === "original_file" && doc.storagePath !== "pending") {
    const buffer = await readStoredFile(doc.storagePath);
    attachments.push({
      mimeType: doc.mimeType,
      data: buffer,
      label: doc.originalFilename,
    });
  } else if (route.attachmentStrategy === "embedded_assets") {
    for (const asset of doc.embeddedAssets) {
      const buffer = await readStoredFile(asset.storagePath);
      attachments.push({
        mimeType: asset.mimeType,
        data: buffer,
        label: asset.sourceUnitIndex
          ? `Unit ${asset.sourceUnitIndex} — ${asset.filename}`
          : asset.filename,
      });
    }
  }

  return {
    documentId: doc.id,
    title: doc.title,
    originalFilename: doc.originalFilename,
    route,
    sourceContextText,
    attachments,
  };
}

export async function generateForDocument<TOutput = string>(
  documentId: string,
  options: Omit<AiGenerateRequest<TOutput>, "attachments" | "routeHint"> & {
    /** Optional wrapper that combines the document's extracted text context with the task prompt. */
    includeSourceContext?: boolean;
  }
): Promise<AiGenerateResult<TOutput> & { route: DocumentRouteDecision }> {
  const prepared = await prepareDocumentAiPayload(documentId);
  const includeSourceContext = options.includeSourceContext ?? true;

  const fullPrompt =
    includeSourceContext && prepared.sourceContextText
      ? `${options.prompt}\n\n--- SOURCE DOCUMENT: ${prepared.title} (${prepared.originalFilename}) ---\n${prepared.sourceContextText}`
      : options.prompt;

  const result = await getAiService().generate<TOutput>({
    ...options,
    prompt: fullPrompt,
    attachments: prepared.attachments,
    routeHint: prepared.route.routePath,
  });

  return {
    ...result,
    route: prepared.route,
  };
}
