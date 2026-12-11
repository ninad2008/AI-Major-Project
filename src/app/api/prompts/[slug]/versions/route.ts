import { NextRequest } from "next/server";
import { z } from "zod";
import { createPromptVersion } from "@/lib/prompts/registry";
import { errorResponse, okResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createVersionSchema = z.object({
  systemInstruction: z
    .string()
    .trim()
    .min(20, "System instruction must be at least 20 characters."),
  userPromptTemplate: z
    .string()
    .trim()
    .min(10, "User prompt template must be at least 10 characters."),
  temperature: z.number().min(0).max(1).optional(),
  versionTag: z.string().trim().min(1).max(32).optional(),
  changeNotes: z.string().trim().max(300).optional(),
  setActive: z.boolean().optional(),
});

export async function POST(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const body = await request.json();
    const parsed = createVersionSchema.parse(body);

    const result = await createPromptVersion(slug, parsed);
    return okResponse(result, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
