import { listPromptTemplates } from "@/lib/prompts/registry";
import { errorResponse, okResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const templates = await listPromptTemplates();
    return okResponse(templates);
  } catch (error) {
    return errorResponse(error);
  }
}
