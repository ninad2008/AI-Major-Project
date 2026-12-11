import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse, okResponse } from "@/lib/errors";
import { isEnvVarSet, listAssistantProfiles } from "@/lib/prompt-lab/assistants";
import { isAiMockMode } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createAssistantSchema = z.object({
  name: z.string().trim().min(2).max(80),
  provider: z.enum(["gemini", "openai-compatible"]),
  modelId: z.string().trim().min(2).max(120),
  enabled: z.boolean().optional().default(true),
  supportsVision: z.boolean().optional().default(true),
  supportsJsonSchema: z.boolean().optional().default(true),
  contextWindowLabel: z.string().trim().min(2).max(40).optional().default("128K tokens"),
  strengths: z.string().trim().min(4).max(300),
  limitations: z.string().trim().min(4).max(300),
  apiKeyEnvVar: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9_]{2,60}$/, "Use an uppercase env variable name like OPENAI_API_KEY")
    .default("GEMINI_API_KEY"),
  baseUrl: z.string().trim().url().nullable().optional(),
});

export async function GET() {
  try {
    const profiles = await listAssistantProfiles();
    return okResponse(profiles);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createAssistantSchema.parse(body);

    const created = await prisma.assistantProfile.create({
      data: {
        name: parsed.name,
        provider: parsed.provider,
        modelId: parsed.modelId,
        enabled: parsed.enabled,
        isBuiltIn: false,
        supportsVision: parsed.supportsVision,
        supportsJsonSchema: parsed.supportsJsonSchema,
        contextWindowLabel: parsed.contextWindowLabel,
        strengths: parsed.strengths,
        limitations: parsed.limitations,
        apiKeyEnvVar: parsed.apiKeyEnvVar,
        baseUrl: parsed.baseUrl ?? null,
      },
    });

    return okResponse(
      {
        ...created,
        envKeyConfigured: isAiMockMode() || isEnvVarSet(created.apiKeyEnvVar),
      },
      201
    );
  } catch (error) {
    return errorResponse(error);
  }
}
