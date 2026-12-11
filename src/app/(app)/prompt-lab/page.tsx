import type { Metadata } from "next";

import { prisma } from "@/lib/prisma";
import { requirePageUser } from "@/lib/auth-session";
import { listPromptTemplates } from "@/lib/prompts/registry";
import { listAssistantProfiles } from "@/lib/prompt-lab/assistants";
import { computeCompletenessScore } from "@/lib/prompt-lab/analytics";
import { isBuiltInPromptSlug, type BuiltInPromptSlug } from "@/lib/prompts";
import {
  PromptLabStudio,
  type PromptLabDocumentOption,
} from "@/components/prompt-lab/prompt-lab-studio";
import type {
  PromptColumnRunState,
  PromptTemplateClientDTO,
} from "@/components/prompt-lab/prompt-column-card";

export const metadata: Metadata = {
  title: "Prompt Lab",
  description:
    "Run and compare versioned academic prompts side by side, inspect coverage diffs, edit prompt versions, and benchmark AI assistants.",
};

export const dynamic = "force-dynamic";

export default async function PromptLabPage() {
  const user = await requirePageUser("/prompt-lab");
  const [documents, templates, assistants] = await Promise.all([
    prisma.document.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        originalFilename: true,
        type: true,
        qualityRating: true,
      },
    }),
    listPromptTemplates(),
    listAssistantProfiles(),
  ]);

  const builtInTemplates: PromptTemplateClientDTO[] = templates
    .filter((t) => isBuiltInPromptSlug(t.slug))
    .map((t) => ({
      id: t.id,
      slug: t.slug as BuiltInPromptSlug,
      name: t.name,
      description: t.description,
      activeVersion: t.activeVersion,
      versions: t.versions.map((v) => ({
        id: v.id,
        version: v.version,
        versionTag: v.versionTag,
        systemInstruction: v.systemInstruction,
        userPromptTemplate: v.userPromptTemplate,
        temperature: v.temperature,
        changeNotes: v.changeNotes,
      })),
    }));

  // Hydrate latest saved PromptLabRun per slug for the first document (if any)
  const initialRunsBySlug: Partial<Record<BuiltInPromptSlug, PromptColumnRunState>> = {};
  if (documents[0]) {
    const recentRuns = await prisma.promptLabRun.findMany({
      where: { documentId: documents[0].id },
      orderBy: { createdAt: "desc" },
      take: 15,
    });

    for (const run of recentRuns) {
      if (!isBuiltInPromptSlug(run.promptSlug) || initialRunsBySlug[run.promptSlug]) {
        continue;
      }
      let parsedOutput: unknown = null;
      try {
        parsedOutput = JSON.parse(run.outputJson);
      } catch {
        parsedOutput = null;
      }

      const tpl = builtInTemplates.find((t) => t.slug === run.promptSlug);
      const ver = tpl?.versions.find((v) => v.version === run.promptVersion);

      initialRunsBySlug[run.promptSlug] = {
        runId: run.id,
        slug: run.promptSlug,
        status: run.errorMessage ? "error" : "ok",
        version: run.promptVersion,
        versionTag: run.promptVersionTag,
        isCustomVariant: Boolean(run.customPromptText),
        systemInstruction: run.customPromptText ?? ver?.systemInstruction ?? "",
        userPromptTemplate: ver?.userPromptTemplate ?? "",
        modelId: run.modelId,
        routePath: run.routePath,
        mode: run.mode,
        output: run.errorMessage ? null : parsedOutput,
        latencyMs: run.latencyMs,
        promptTokens: run.promptTokens,
        outputTokens: run.outputTokens,
        totalTokens: run.totalTokens,
        completeness: run.errorMessage
          ? { score: 0, breakdown: [] }
          : computeCompletenessScore(run.promptSlug, parsedOutput),
        userRating: run.userRating,
        errorMessage: run.errorMessage,
      };
    }
  }

  const docOptions: PromptLabDocumentOption[] = documents.map((d) => ({
    id: d.id,
    title: d.title,
    originalFilename: d.originalFilename,
    type: d.type,
    qualityRating: d.qualityRating,
  }));

  return (
    <PromptLabStudio
      documents={docOptions}
      initialTemplates={builtInTemplates}
      initialRunsBySlug={initialRunsBySlug}
      assistants={assistants.map((a) => ({
        id: a.id,
        name: a.name,
        provider: a.provider,
        modelId: a.modelId,
        enabled: a.enabled,
        supportsVision: a.supportsVision,
        supportsJsonSchema: a.supportsJsonSchema,
        contextWindowLabel: a.contextWindowLabel,
        strengths: a.strengths,
        limitations: a.limitations,
        apiKeyEnvVar: a.apiKeyEnvVar,
        envKeyConfigured: a.envKeyConfigured,
      }))}
    />
  );
}
