import { NextRequest } from "next/server";
import { z } from "zod";
import { activatePromptVersion, getPromptTemplateBySlug } from "@/lib/prompts/registry";
import { errorResponse, okResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const activateSchema = z.object({
  activeVersion: z.number().int().min(1),
});

export async function GET(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const { searchParams } = new URL(request.url);
    const versionParam = searchParams.get("version");
    const versionNumber = versionParam ? Number(versionParam) : undefined;

    const result = await getPromptTemplateBySlug(
      slug,
      versionNumber && Number.isInteger(versionNumber) ? versionNumber : undefined
    );

    return okResponse(result);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const body = await request.json();
    const parsed = activateSchema.parse(body);

    const updated = await activatePromptVersion(slug, parsed.activeVersion);
    return okResponse(updated);
  } catch (error) {
    return errorResponse(error);
  }
}
