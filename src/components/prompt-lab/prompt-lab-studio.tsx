"use client";

import * as React from "react";
import Link from "next/link";
import {
  Columns3,
  Cpu,
  FilePlus2,
  FlaskConical,
  GitCompareArrows,
  Play,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import { BUILT_IN_PROMPT_SLUGS, type BuiltInPromptSlug } from "@/lib/prompts/types";
import { computeCrossPromptDiff } from "@/lib/prompt-lab/analytics";
import type { DocumentQualityRating } from "@/lib/document-quality";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/layout/empty-state";
import { QualityBadge } from "@/components/workspace/quality-badge";
import {
  PromptColumnCard,
  type PromptColumnRunState,
  type PromptTemplateClientDTO,
} from "@/components/prompt-lab/prompt-column-card";
import {
  CompareAssistantsPanel,
  type AssistantOption,
} from "@/components/prompt-lab/compare-assistants-panel";

export interface PromptLabDocumentOption {
  id: string;
  title: string;
  originalFilename: string;
  type: string;
  qualityRating: DocumentQualityRating | null;
}

const ORDERED_SLUGS: BuiltInPromptSlug[] = [
  BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION,
  BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING,
  BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION,
];

export function PromptLabStudio({
  documents,
  initialTemplates,
  initialRunsBySlug,
  assistants,
}: {
  documents: PromptLabDocumentOption[];
  initialTemplates: PromptTemplateClientDTO[];
  initialRunsBySlug: Partial<Record<BuiltInPromptSlug, PromptColumnRunState>>;
  assistants: AssistantOption[];
}) {
  const [selectedDocId, setSelectedDocId] = React.useState<string>(documents[0]?.id ?? "");
  const [templates, setTemplates] = React.useState<PromptTemplateClientDTO[]>(initialTemplates);
  const [selectedVersions, setSelectedVersions] = React.useState<Record<BuiltInPromptSlug, number>>(
    () => {
      const map = {} as Record<BuiltInPromptSlug, number>;
      for (const slug of ORDERED_SLUGS) {
        const tpl = initialTemplates.find((t) => t.slug === slug);
        map[slug] = tpl?.activeVersion ?? 1;
      }
      return map;
    }
  );

  const [runsBySlug, setRunsBySlug] =
    React.useState<Partial<Record<BuiltInPromptSlug, PromptColumnRunState>>>(initialRunsBySlug);
  const [loadingSlugs, setLoadingSlugs] = React.useState<Set<BuiltInPromptSlug>>(() => new Set());
  const [showDiffHighlights, setShowDiffHighlights] = React.useState(true);

  const selectedDoc = documents.find((d) => d.id === selectedDocId) ?? null;

  const runSlugs = React.useCallback(
    async (
      targets: {
        slug: BuiltInPromptSlug;
        version?: number;
        customSystemInstruction?: string;
        customUserPromptTemplate?: string;
        temperature?: number;
      }[]
    ) => {
      if (!selectedDocId) {
        toast.error("Upload or select a document first");
        return;
      }

      setLoadingSlugs((prev) => {
        const next = new Set(prev);
        targets.forEach((t) => next.add(t.slug));
        return next;
      });

      try {
        const response = await fetch("/api/prompt-lab/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            documentId: selectedDocId,
            runs: targets.map((t) => ({
              slug: t.slug,
              version: t.version ?? selectedVersions[t.slug],
              customSystemInstruction: t.customSystemInstruction,
              customUserPromptTemplate: t.customUserPromptTemplate,
              temperature: t.temperature,
            })),
          }),
        });
        const body = await response.json();
        if (!response.ok || !body?.data?.results) {
          throw new Error(body?.error?.message ?? "Prompt Lab run failed.");
        }

        const results = body.data.results as PromptColumnRunState[];
        setRunsBySlug((prev) => {
          const next = { ...prev };
          for (const res of results) {
            next[res.slug] = res;
          }
          return next;
        });

        const okCount = results.filter((r) => r.status === "ok").length;
        toast.success(
          `Completed ${okCount} of ${results.length} prompt ${results.length === 1 ? "run" : "runs"}`
        );
      } catch (err) {
        toast.error("Prompt execution failed", {
          description: err instanceof Error ? err.message : "Please try again.",
        });
      } finally {
        setLoadingSlugs((prev) => {
          const next = new Set(prev);
          targets.forEach((t) => next.delete(t.slug));
          return next;
        });
      }
    },
    [selectedDocId, selectedVersions]
  );

  const handleSaveNewVersionAndRun = async (
    slug: BuiltInPromptSlug,
    payload: {
      systemInstruction: string;
      userPromptTemplate: string;
      temperature: number;
      changeNotes: string;
    }
  ) => {
    const response = await fetch(`/api/prompts/${slug}/versions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        setActive: true,
      }),
    });
    const body = await response.json();
    if (!response.ok || !body?.data?.createdVersion) {
      toast.error("Could not save new prompt version", {
        description: body?.error?.message ?? "Validation error",
      });
      return;
    }

    const updatedTemplate = body.data.template as PromptTemplateClientDTO;
    const newVersion = body.data.createdVersion.version as number;

    setTemplates((prev) =>
      prev.map((tpl) => (tpl.slug === slug ? { ...tpl, ...updatedTemplate } : tpl))
    );
    setSelectedVersions((prev) => ({ ...prev, [slug]: newVersion }));
    toast.success(`Saved v${newVersion} and re-running…`);

    await runSlugs([{ slug, version: newVersion }]);
  };

  const handleRateRun = async (slug: BuiltInPromptSlug, runId: string, rating: number) => {
    setRunsBySlug((prev) => {
      const current = prev[slug];
      if (!current) return prev;
      return { ...prev, [slug]: { ...current, userRating: rating } };
    });

    const response = await fetch(`/api/prompt-lab/runs/${runId}/rating`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating }),
    });
    if (!response.ok) {
      toast.error("Could not save rating");
      return;
    }
    toast.success(`Saved ${rating}/5 rating`);
  };

  const diffResult = React.useMemo(() => {
    const outputs: Partial<Record<BuiltInPromptSlug, unknown>> = {};
    let readyCount = 0;
    for (const slug of ORDERED_SLUGS) {
      const run = runsBySlug[slug];
      if (run?.status === "ok" && run.output) {
        outputs[slug] = run.output;
        readyCount += 1;
      }
    }
    if (readyCount < 2) return null;
    return computeCrossPromptDiff(outputs);
  }, [runsBySlug]);

  const anyRunning = loadingSlugs.size > 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="border-border flex flex-col gap-4 border-b pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="subtle">
              <FlaskConical className="size-3" aria-hidden="true" />
              Versioned Prompt Studio
            </Badge>
            <Badge variant="outline">3 Prompts · Diff View · Model Comparison</Badge>
          </div>
          <h1 className="type-h1">Prompt Lab</h1>
          <p className="type-body text-muted-foreground max-w-2xl">
            Run all three prompts side by side on any uploaded document, highlight what each prompt
            uniquely captured, iterate &amp; save new prompt versions, and compare AI assistants.
          </p>
        </div>

        {/* Document Picker */}
        {documents.length > 0 && (
          <div className="flex flex-col gap-1.5 sm:min-w-[300px]">
            <label
              htmlFor="prompt-lab-document"
              className="text-muted-foreground text-xs font-semibold tracking-wide uppercase"
            >
              Target Document
            </label>
            <div className="flex items-center gap-2">
              <select
                id="prompt-lab-document"
                value={selectedDocId}
                onChange={(e) => {
                  setSelectedDocId(e.target.value);
                  setRunsBySlug({});
                }}
                className="border-input bg-card text-foreground focus-visible:outline-ring h-9 flex-1 rounded-md border px-3 text-sm focus-visible:outline-2"
              >
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    [{doc.type}] {doc.title}
                  </option>
                ))}
              </select>
              {selectedDoc && <QualityBadge rating={selectedDoc.qualityRating} />}
            </div>
          </div>
        )}
      </section>

      {documents.length === 0 ? (
        <EmptyState
          icon={<FilePlus2 className="size-6" />}
          title="Upload a document to launch Prompt Lab"
          description="Prompt Lab evaluates your versioned prompts and AI assistants against real uploaded PDFs, slides, Word documents, or scanned images."
          action={
            <Button asChild size="sm">
              <Link href="/documents/new">
                <FilePlus2 className="size-4" aria-hidden="true" />
                Upload First Document
              </Link>
            </Button>
          }
        />
      ) : (
        <Tabs defaultValue="side-by-side" className="gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList aria-label="Prompt Lab modes">
              <TabsTrigger value="side-by-side">
                <Columns3 className="size-3.5" aria-hidden="true" />
                Side-by-Side Prompts (3 Columns)
              </TabsTrigger>
              <TabsTrigger value="compare-assistants">
                <Cpu className="size-3.5" aria-hidden="true" />
                Compare AI Assistants
              </TabsTrigger>
            </TabsList>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={showDiffHighlights ? "subtle" : "outline"}
                aria-pressed={showDiffHighlights}
                onClick={() => setShowDiffHighlights((prev) => !prev)}
              >
                <GitCompareArrows className="size-3.5" aria-hidden="true" />
                Diff Highlights {showDiffHighlights ? "On" : "Off"}
              </Button>
              <Button
                type="button"
                size="sm"
                isLoading={anyRunning}
                onClick={() => void runSlugs(ORDERED_SLUGS.map((slug) => ({ slug })))}
              >
                <Play className="size-3.5" aria-hidden="true" />
                Run All 3 Prompts
              </Button>
            </div>
          </div>

          {/* MODE 1: 3-Column Side-by-Side Prompt Evaluation */}
          <TabsContent value="side-by-side" className="space-y-4">
            {/* Cross-Prompt Diff Summary Banner */}
            {showDiffHighlights && diffResult && (
              <div className="border-primary/20 bg-primary-subtle/35 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs">
                <div className="flex items-center gap-2">
                  <Sparkles className="text-primary size-4 shrink-0" aria-hidden="true" />
                  <p className="text-foreground">
                    <strong>Cross-Prompt Coverage Diff:</strong> Highlighted{" "}
                    <strong className="font-mono">{diffResult.totalUniqueHighlights}</strong> unique
                    captures that other prompts missed (and{" "}
                    <strong className="font-mono">{diffResult.totalSharedHighlights}</strong>{" "}
                    overlapping signals confirmed across prompts).
                  </p>
                </div>
                <Badge variant="citation">Highlighted inside each column</Badge>
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
              {ORDERED_SLUGS.map((slug) => {
                const tpl = templates.find((t) => t.slug === slug);
                if (!tpl) return null;

                return (
                  <PromptColumnCard
                    key={slug}
                    template={tpl}
                    selectedVersionNumber={selectedVersions[slug] ?? tpl.activeVersion}
                    runState={runsBySlug[slug] ?? null}
                    loading={loadingSlugs.has(slug)}
                    diffColumn={diffResult?.columns[slug] ?? null}
                    showDiffHighlights={showDiffHighlights}
                    onSelectVersion={(ver) =>
                      setSelectedVersions((prev) => ({ ...prev, [slug]: ver }))
                    }
                    onRunColumn={async (customDraft) => {
                      await runSlugs([
                        {
                          slug,
                          customSystemInstruction: customDraft?.systemInstruction,
                          customUserPromptTemplate: customDraft?.userPromptTemplate,
                          temperature: customDraft?.temperature,
                        },
                      ]);
                    }}
                    onSaveNewVersionAndRun={(payload) => handleSaveNewVersionAndRun(slug, payload)}
                    onRateRun={(runId, rating) => handleRateRun(slug, runId, rating)}
                  />
                );
              })}
            </div>
          </TabsContent>

          {/* MODE 2: Compare AI Assistants */}
          <TabsContent value="compare-assistants">
            <CompareAssistantsPanel documentId={selectedDocId} assistants={assistants} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
