"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Gauge,
  Play,
  ScanEye,
  Settings,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { BUILT_IN_PROMPT_SLUGS, type BuiltInPromptSlug } from "@/lib/prompts/types";
import type { AssistantComparisonRow } from "@/lib/prompt-lab/assistants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";

export interface AssistantOption {
  id: string;
  name: string;
  provider: string;
  modelId: string;
  enabled: boolean;
  supportsVision: boolean;
  supportsJsonSchema: boolean;
  contextWindowLabel: string;
  strengths: string;
  limitations: string;
  apiKeyEnvVar: string;
  envKeyConfigured: boolean;
}

const PROMPT_OPTIONS: { slug: BuiltInPromptSlug; label: string }[] = [
  { slug: BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION, label: "Document Summarisation" },
  { slug: BUILT_IN_PROMPT_SLUGS.IMAGE_UNDERSTANDING, label: "Image Understanding" },
  { slug: BUILT_IN_PROMPT_SLUGS.INFORMATION_EXTRACTION, label: "Information Extraction" },
];

export function CompareAssistantsPanel({
  documentId,
  assistants,
}: {
  documentId: string;
  assistants: AssistantOption[];
}) {
  const enabledAssistants = assistants.filter((a) => a.enabled);
  const [selectedSlug, setSelectedSlug] = React.useState<BuiltInPromptSlug>(
    BUILT_IN_PROMPT_SLUGS.DOCUMENT_SUMMARISATION
  );
  const [selectedIds, setSelectedIds] = React.useState<string[]>(() =>
    enabledAssistants.map((a) => a.id)
  );
  const [running, setRunning] = React.useState(false);
  const [results, setResults] = React.useState<AssistantComparisonRow[] | null>(null);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  const toggleAssistant = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleRunCompare = async () => {
    if (!documentId) {
      toast.error("Select a document first");
      return;
    }
    if (selectedIds.length === 0) {
      toast.error("Select at least one AI assistant to compare");
      return;
    }

    setRunning(true);
    try {
      const response = await fetch("/api/prompt-lab/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId,
          promptSlug: selectedSlug,
          assistantIds: selectedIds,
        }),
      });
      const body = await response.json();
      if (!response.ok || !body?.data?.results) {
        throw new Error(body?.error?.message ?? "Assistant comparison failed.");
      }

      setResults(body.data.results as AssistantComparisonRow[]);
      toast.success(`Compared ${body.data.results.length} AI assistants`);
    } catch (err) {
      toast.error("Comparison failed", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setRunning(false);
    }
  };

  const fastestId = React.useMemo(() => {
    if (!results) return null;
    const okRows = results.filter((r) => r.status === "ok" && r.latencyMs > 0);
    if (okRows.length < 2) return null;
    return okRows.reduce((best, cur) => (cur.latencyMs < best.latencyMs ? cur : best)).assistantId;
  }, [results]);

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="border-border bg-card space-y-4 rounded-2xl border p-5 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="type-h3">Compare AI Assistants Side-by-Side</h2>
            <p className="text-muted-foreground text-xs">
              Run the exact same document and prompt across multiple configured models/providers to
              benchmark capabilities, speed, token efficiency, and limitations.
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/settings">
              <Settings className="size-3.5" aria-hidden="true" />
              Configure Models in Settings
            </Link>
          </Button>
        </div>

        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          <div className="space-y-1.5">
            <label
              htmlFor="compare-prompt-select"
              className="text-muted-foreground text-xs font-semibold tracking-wide uppercase"
            >
              Prompt to Benchmark
            </label>
            <select
              id="compare-prompt-select"
              value={selectedSlug}
              onChange={(e) => setSelectedSlug(e.target.value as BuiltInPromptSlug)}
              className="border-input bg-background text-foreground focus-visible:outline-ring h-9 w-full rounded-md border px-3 text-sm focus-visible:outline-2"
            >
              {PROMPT_OPTIONS.map((opt) => (
                <option key={opt.slug} value={opt.slug}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              Select Assistants ({selectedIds.length} selected)
            </span>
            <div className="flex flex-wrap gap-2">
              {assistants.map((assistant) => {
                const checked = selectedIds.includes(assistant.id);
                return (
                  <button
                    key={assistant.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleAssistant(assistant.id)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                      checked
                        ? "border-primary bg-primary-subtle text-primary-subtle-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    <Cpu className="size-3.5" aria-hidden="true" />
                    <span>{assistant.name}</span>
                    {!assistant.enabled && (
                      <Badge variant="outline" className="text-[10px]">
                        Disabled in Settings
                      </Badge>
                    )}
                    {!assistant.envKeyConfigured && (
                      <Badge variant="warning" className="text-[10px]">
                        Missing {assistant.apiKeyEnvVar}
                      </Badge>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="border-border/70 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <p className="text-muted-foreground text-xs">
            {enabledAssistants.length < 2
              ? "Tip: Enable 2+ models in Settings to compare multiple assistants simultaneously."
              : `${enabledAssistants.length} assistants enabled in Settings.`}
          </p>
          <Button
            type="button"
            size="sm"
            isLoading={running}
            disabled={!documentId || selectedIds.length === 0}
            onClick={() => void handleRunCompare()}
          >
            <Play className="size-3.5" aria-hidden="true" />
            Run Comparison ({selectedIds.length})
          </Button>
        </div>
      </div>

      {/* Loading State */}
      {running && (
        <div className="border-border bg-card space-y-3 rounded-2xl border p-5">
          <Skeleton className="h-5 w-52" />
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
        </div>
      )}

      {/* Comparison Matrix Table */}
      {!running && results && results.length > 0 && (
        <div className="border-border bg-card overflow-hidden rounded-2xl border shadow-2xs">
          <div className="border-border bg-muted/45 flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
            <div className="flex items-center gap-2">
              <Gauge className="text-primary size-4" aria-hidden="true" />
              <h3 className="text-foreground text-sm font-semibold">
                Capabilities, Speed &amp; Limitations Matrix
              </h3>
            </div>
            <CopyButton
              text={JSON.stringify(results, null, 2)}
              label="Copy Matrix JSON"
              toastMessage="Comparison matrix copied"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-border bg-muted/20 text-muted-foreground border-b text-[11px] font-semibold tracking-wide uppercase">
                  <th className="px-4 py-3">Assistant / Model</th>
                  <th className="px-4 py-3">Capabilities</th>
                  <th className="px-4 py-3">Speed &amp; Tokens</th>
                  <th className="px-4 py-3">Completeness</th>
                  <th className="px-4 py-3">Strengths &amp; Limitations</th>
                  <th className="px-4 py-3 text-right">Output</th>
                </tr>
              </thead>
              <tbody className="divide-border/70 divide-y">
                {results.map((row) => {
                  const isFastest = fastestId === row.assistantId;
                  const isExpanded = expandedId === row.assistantId;

                  return (
                    <React.Fragment key={row.assistantId}>
                      <tr className="hover:bg-muted/20 align-top transition-colors">
                        <td className="px-4 py-3.5">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-foreground font-semibold">{row.name}</span>
                              {isFastest && (
                                <Badge variant="verified">
                                  <Zap aria-hidden="true" />
                                  Fastest
                                </Badge>
                              )}
                            </div>
                            <p className="text-muted-foreground font-mono text-[11px]">
                              {row.provider} · {row.modelId}
                            </p>
                            {row.status === "error" ? (
                              <Badge variant="destructive">
                                <AlertCircle aria-hidden="true" />
                                Failed
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {row.mode} · {row.routePath}
                              </Badge>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap gap-1.5">
                            <Badge variant={row.capabilities.supportsVision ? "subtle" : "outline"}>
                              <ScanEye aria-hidden="true" />
                              {row.capabilities.supportsVision ? "Vision" : "Text only"}
                            </Badge>
                            <Badge
                              variant={
                                row.capabilities.supportsJsonSchema ? "secondary" : "outline"
                              }
                            >
                              {row.capabilities.supportsJsonSchema ? "Strict JSON" : "Basic JSON"}
                            </Badge>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {row.capabilities.contextWindowLabel}
                            </Badge>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {row.status === "ok" ? (
                            <div className="space-y-1 font-mono text-xs">
                              <p className="text-foreground font-semibold">{row.latencyMs} ms</p>
                              {row.tokensPerSecond !== null && (
                                <p className="text-muted-foreground text-[11px]">
                                  {row.tokensPerSecond} tok/s
                                </p>
                              )}
                              <p className="text-muted-foreground text-[11px]">
                                {row.totalTokens} tokens ({row.promptTokens} in / {row.outputTokens}{" "}
                                out)
                              </p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {row.status === "ok" ? (
                            <div className="space-y-1">
                              <Badge
                                variant={
                                  row.completenessScore >= 80
                                    ? "verified"
                                    : row.completenessScore >= 50
                                      ? "warning"
                                      : "destructive"
                                }
                              >
                                <CheckCircle2 aria-hidden="true" />
                                {row.completenessScore}%
                              </Badge>
                              <div className="bg-muted h-1.5 w-20 overflow-hidden rounded-full">
                                <div
                                  className="bg-primary h-full"
                                  style={{ width: `${row.completenessScore}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-destructive text-xs">—</span>
                          )}
                        </td>

                        <td className="max-w-xs px-4 py-3.5 text-xs">
                          <p className="text-foreground leading-relaxed">
                            <strong>Strengths:</strong> {row.strengths}
                          </p>
                          <p className="text-muted-foreground mt-1 leading-relaxed">
                            <strong>Limitations:</strong> {row.limitations}
                          </p>
                          {row.errorMessage && (
                            <p className="bg-destructive-subtle/70 text-destructive-subtle-foreground mt-1.5 rounded px-2 py-1">
                              {row.errorMessage}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {row.output !== null && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setExpandedId(isExpanded ? null : row.assistantId)}
                            >
                              {isExpanded ? "Hide JSON" : "Inspect"}
                            </Button>
                          )}
                        </td>
                      </tr>

                      {isExpanded && row.output !== null && (
                        <tr className="bg-muted/25">
                          <td colSpan={6} className="px-5 py-4">
                            <div className="mb-2 flex items-center justify-between">
                              <span className="text-foreground text-xs font-semibold">
                                Output from {row.name} ({row.modelId})
                              </span>
                              <CopyButton
                                text={JSON.stringify(row.output, null, 2)}
                                label="Copy Output"
                              />
                            </div>
                            <pre className="border-border bg-card text-foreground max-h-72 overflow-auto rounded-lg border p-3.5 font-mono text-xs leading-relaxed">
                              {JSON.stringify(row.output, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!running && !results && (
        <EmptyState
          compact
          icon={<Sparkles className="size-5" />}
          title="Ready to benchmark assistants"
          description="Pick a prompt and two or more assistants above, then click Run Comparison to compare speed, capabilities, completeness, and trade-offs side by side."
        />
      )}
    </div>
  );
}
