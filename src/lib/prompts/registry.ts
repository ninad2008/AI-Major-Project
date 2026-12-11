import "server-only";
import type { PrismaClient, PromptTemplate, PromptVersion } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import {
  generateForDocument,
  getAiService,
  type AiCallMetrics,
  type AiMediaAttachment,
  type AiRoutePath,
} from "@/lib/ai";
import type { DocumentRouteDecision } from "@/lib/ai/routing";
import {
  BUILT_IN_PROMPTS,
  getBuiltInPromptDefinition,
  type BuiltInPromptOutputMap,
} from "@/lib/prompts/catalog";
import { renderPromptTemplate, type BuiltInPromptSlug } from "@/lib/prompts/types";

export interface PromptTemplateWithVersions extends PromptTemplate {
  versions: PromptVersion[];
  currentVersion: PromptVersion | null;
}

export interface CreatePromptVersionInput {
  systemInstruction: string;
  userPromptTemplate: string;
  temperature?: number;
  versionTag?: string;
  changeNotes?: string;
  setActive?: boolean;
}

let seededOnce = false;

/**
 * Idempotently ensures the 3 built-in versioned prompts exist in SQLite.
 * Existing user-created versions (v2+) and activeVersion selections are preserved.
 */
export async function ensureBuiltInPromptsSeeded(
  db: PrismaClient = prisma,
  options: { force?: boolean } = {}
): Promise<void> {
  if (seededOnce && !options.force && db === prisma) {
    return;
  }

  for (const def of BUILT_IN_PROMPTS) {
    const existing = await db.promptTemplate.findUnique({
      where: { slug: def.slug },
      include: { versions: { select: { version: true } } },
    });

    if (!existing) {
      await db.promptTemplate.create({
        data: {
          slug: def.slug,
          name: def.name,
          description: def.description,
          kind: def.kind,
          isBuiltIn: true,
          activeVersion: def.version,
          versions: {
            create: {
              version: def.version,
              versionTag: def.versionTag,
              systemInstruction: def.systemInstruction,
              userPromptTemplate: def.userPromptTemplate,
              outputSchemaJson: JSON.stringify(def.responseSchema),
              temperature: def.temperature,
              changeNotes: def.changeNotes,
              isPublished: true,
            },
          },
        },
      });
      continue;
    }

    const hasSeedVersion = existing.versions.some((v) => v.version === def.version);
    if (!hasSeedVersion) {
      await db.promptVersion.create({
        data: {
          templateId: existing.id,
          version: def.version,
          versionTag: def.versionTag,
          systemInstruction: def.systemInstruction,
          userPromptTemplate: def.userPromptTemplate,
          outputSchemaJson: JSON.stringify(def.responseSchema),
          temperature: def.temperature,
          changeNotes: def.changeNotes,
          isPublished: true,
        },
      });
    }
  }

  if (db === prisma) {
    seededOnce = true;
  }
}

function attachCurrentVersion(
  template: PromptTemplate & { versions: PromptVersion[] }
): PromptTemplateWithVersions {
  const currentVersion =
    template.versions.find((v) => v.version === template.activeVersion) ??
    template.versions[0] ??
    null;

  return {
    ...template,
    currentVersion,
  };
}

export async function listPromptTemplates(
  db: PrismaClient = prisma
): Promise<PromptTemplateWithVersions[]> {
  await ensureBuiltInPromptsSeeded(db);

  const templates = await db.promptTemplate.findMany({
    orderBy: [{ isBuiltIn: "desc" }, { createdAt: "asc" }],
    include: {
      versions: {
        orderBy: { version: "desc" },
      },
    },
  });

  return templates.map(attachCurrentVersion);
}

export async function getPromptTemplateBySlug(
  slug: string,
  versionNumber?: number,
  db: PrismaClient = prisma
): Promise<{
  template: PromptTemplateWithVersions;
  selectedVersion: PromptVersion;
}> {
  await ensureBuiltInPromptsSeeded(db);

  const template = await db.promptTemplate.findUnique({
    where: { slug },
    include: {
      versions: {
        orderBy: { version: "desc" },
      },
    },
  });

  if (!template) {
    throw new AppError("PROMPT_NOT_FOUND", `Prompt "${slug}" was not found in registry.`, 404);
  }

  const targetVersion = versionNumber ?? template.activeVersion;
  const selectedVersion = template.versions.find((v) => v.version === targetVersion);

  if (!selectedVersion) {
    throw new AppError(
      "PROMPT_VERSION_NOT_FOUND",
      `Version v${targetVersion} of prompt "${slug}" was not found.`,
      404
    );
  }

  return {
    template: attachCurrentVersion(template),
    selectedVersion,
  };
}

export async function createPromptVersion(
  slug: string,
  input: CreatePromptVersionInput,
  db: PrismaClient = prisma
): Promise<{ template: PromptTemplateWithVersions; createdVersion: PromptVersion }> {
  await ensureBuiltInPromptsSeeded(db);

  const existing = await db.promptTemplate.findUnique({
    where: { slug },
    include: {
      versions: {
        orderBy: { version: "desc" },
        take: 1,
      },
    },
  });

  if (!existing) {
    throw new AppError("PROMPT_NOT_FOUND", `Prompt "${slug}" was not found in registry.`, 404);
  }

  const latest = existing.versions[0];
  const nextVersion = (latest?.version ?? 0) + 1;
  const versionTag = input.versionTag?.trim() || `${nextVersion}.0.0`;
  const setActive = input.setActive ?? true;

  const createdVersion = await db.$transaction(async (tx) => {
    const created = await tx.promptVersion.create({
      data: {
        templateId: existing.id,
        version: nextVersion,
        versionTag,
        systemInstruction: input.systemInstruction,
        userPromptTemplate: input.userPromptTemplate,
        outputSchemaJson: latest?.outputSchemaJson ?? "{}",
        temperature: input.temperature ?? latest?.temperature ?? 0.15,
        changeNotes: input.changeNotes?.trim() || null,
        isPublished: true,
      },
    });

    if (setActive) {
      await tx.promptTemplate.update({
        where: { id: existing.id },
        data: { activeVersion: nextVersion },
      });
    }

    return created;
  });

  const refreshed = await db.promptTemplate.findUniqueOrThrow({
    where: { id: existing.id },
    include: { versions: { orderBy: { version: "desc" } } },
  });

  return {
    template: attachCurrentVersion(refreshed),
    createdVersion,
  };
}

export async function activatePromptVersion(
  slug: string,
  versionNumber: number,
  db: PrismaClient = prisma
): Promise<PromptTemplateWithVersions> {
  await ensureBuiltInPromptsSeeded(db);

  const existing = await db.promptTemplate.findUnique({
    where: { slug },
    include: { versions: true },
  });

  if (!existing) {
    throw new AppError("PROMPT_NOT_FOUND", `Prompt "${slug}" was not found in registry.`, 404);
  }

  const target = existing.versions.find((v) => v.version === versionNumber);
  if (!target) {
    throw new AppError(
      "PROMPT_VERSION_NOT_FOUND",
      `Version v${versionNumber} of prompt "${slug}" does not exist.`,
      404
    );
  }

  const updated = await db.promptTemplate.update({
    where: { id: existing.id },
    data: { activeVersion: versionNumber },
    include: { versions: { orderBy: { version: "desc" } } },
  });

  return attachCurrentVersion(updated);
}

export interface RunRegisteredPromptOptions {
  documentId?: string;
  documentTitle?: string;
  sourceContent?: string;
  attachments?: AiMediaAttachment[];
  additionalInstructions?: string;
  version?: number;
  model?: string;
  routeHint?: AiRoutePath;
}

export interface RunRegisteredPromptResult<TOutput> {
  data: TOutput;
  rawText: string;
  metrics: AiCallMetrics;
  route?: DocumentRouteDecision;
  promptMeta: {
    slug: string;
    templateId: string;
    versionId: string;
    version: number;
    versionTag: string;
  };
}

/**
 * Executes one of the 3 built-in registered prompts using the active (or specified)
 * DB-stored PromptVersion, strict Gemini JSON schema, and runtime Zod validation.
 */
export async function runRegisteredPrompt<TSlug extends BuiltInPromptSlug>(
  slug: TSlug,
  options: RunRegisteredPromptOptions
): Promise<RunRegisteredPromptResult<BuiltInPromptOutputMap[TSlug]>> {
  const definition = getBuiltInPromptDefinition(slug);
  const { template, selectedVersion } = await getPromptTemplateBySlug(slug, options.version);

  const promptMeta = {
    slug: template.slug,
    templateId: template.id,
    versionId: selectedVersion.id,
    version: selectedVersion.version,
    versionTag: selectedVersion.versionTag,
  };

  if (options.documentId) {
    const renderedTaskPrompt = renderPromptTemplate(selectedVersion.userPromptTemplate, {
      documentTitle: options.documentTitle ?? "Uploaded Academic Document",
      additionalInstructions: options.additionalInstructions ?? "None",
      sourceContent: options.sourceContent ?? "(See source document context below)",
    });

    const result = await generateForDocument<BuiltInPromptOutputMap[TSlug]>(options.documentId, {
      operation: `prompt:${slug}:v${selectedVersion.version}`,
      systemInstruction: selectedVersion.systemInstruction,
      prompt: renderedTaskPrompt,
      responseSchema: definition.responseSchema,
      zodSchema: definition.zodSchema,
      temperature: selectedVersion.temperature,
      model: options.model,
      mockResponse: definition.mockOutput,
    });

    return {
      data: result.data,
      rawText: result.rawText,
      metrics: result.metrics,
      route: result.route,
      promptMeta,
    };
  }

  const renderedPrompt = renderPromptTemplate(selectedVersion.userPromptTemplate, {
    documentTitle: options.documentTitle ?? "Untitled Source",
    additionalInstructions: options.additionalInstructions ?? "None",
    sourceContent: options.sourceContent ?? "not provided",
  });

  const result = await getAiService().generate<BuiltInPromptOutputMap[TSlug]>({
    operation: `prompt:${slug}:v${selectedVersion.version}`,
    systemInstruction: selectedVersion.systemInstruction,
    prompt: renderedPrompt,
    attachments: options.attachments,
    responseSchema: definition.responseSchema,
    zodSchema: definition.zodSchema,
    temperature: selectedVersion.temperature,
    model: options.model,
    routeHint: options.routeHint,
    mockResponse: definition.mockOutput,
  });

  return {
    data: result.data,
    rawText: result.rawText,
    metrics: result.metrics,
    promptMeta,
  };
}
