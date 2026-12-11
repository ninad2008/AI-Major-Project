import { NextRequest } from "next/server";
import { z } from "zod";
import { BUILT_IN_PROMPT_SLUGS } from "@/lib/prompts";
import { compareAssistantsOnDocument } from "@/lib/prompt-lab/assistants";
import { errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { assertDocumentOwnedByUser } from "@/lib/ownership";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const compareSchema = z.object({
  documentId: z.string().trim().min(1),
  promptSlug: z.enum([
    BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
    BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
    BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
  ]),
  assistantIds: z.array(z.string().trim().min(1)).min(1).max(6),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const parsed = compareSchema.parse(body);
    await assertDocumentOwnedByUser(parsed.documentId, user.id);

    const results = await compareAssistantsOnDocument(parsed);
    return okResponse({
      documentId: parsed.documentId,
      promptSlug: parsed.promptSlug,
      results,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
