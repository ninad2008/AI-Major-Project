"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Edit3,
  Play,
  Save,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import type { BuiltInPromptSlug } from "@/lib/prompts/types";
import type { CompletenessEvaluation, CrossPromptDiffColumn } from "@/lib/prompt-lab/analytics";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Skeleton } from "@/components/ui/skeleton";

export interface PromptVersionOption {
  id: string;
  version: number;
  versionTag: string;
  systemInstruction: string;
  userPromptTemplate: string;
  temperature: number;
  changeNotes: string | null;
}

export interface PromptTemplateClientDTO {
  id: string;
  slug: BuiltInPromptSlug;
  name: string;
  description: string;
  activeVersion: number;
  versions: PromptVersionOption[];
}

export interface PromptColumnRunState {
  runId: string;
  slug: BuiltInPromptSlug;
  status: "ok" | "error";
  version: number;
  versionTag: string;
  isCustomVariant: boolean;
  systemInstruction: string;
  userPromptTemplate: string;
  modelId: string;
  routePath: string;
  mode: string;
  output: unknown | null;
  latencyMs: number;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  completeness: CompletenessEvaluation;
  userRating: number | null;
  errorMessage: string | null;
}

export function PromptColumnCard({
  template,
  selectedVersionNumber,
  runState,
  loading,
  diffColumn,
  showDiffHighlights,
  onSelectVersion,
  onRunColumn,
  onSaveNewVersionAndRun,
  onRateRun,
}: {
  template: PromptTemplateClientDTO;
  selectedVersionNumber: number;
  runState: PromptColumnRunState | null;
  loading: boolean;
  diffColumn: CrossPromptDiffColumn | null;
  showDiffHighlights: boolean;
  onSelectVersion: (version: number) => void;
  onRunColumn: (customDraft?: {
    systemInstruction: string;
    userPromptTemplate: string;
    temperature: number;
  }) => Promise<void>;
  onSaveNewVersionAndRun: (payload: {
    systemInstruction: string;
    userPromptTemplate: string;
    temperature: number;
    changeNotes: string;
  }) => Promise<void>;
  onRateRun: (runId: string, rating: number) => Promise<void>;
}) {
  const activeVerObj =
    template.versions.find((v) => v.version === selectedVersionNumber) ?? template.versions[0];

  const [showPromptText, setShowPromptText] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [draftSystem, setDraftSystem] = React.useState(activeVerObj?.systemInstruction ?? "");
  const [draftUser, setDraftUser] = React.useState(activeVerObj?.userPromptTemplate ?? "");
  const [draftTemp, setDraftTemp] = React.useState(activeVerObj?.temperature ?? 0.15);
  const [draftNotes, setDraftNotes] = React.useState("");
  const [savingVersion, setSavingVersion] = React.useState(false);
  const [ratingBusy, setRatingBusy] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<"formatted" | "json">("formatted");

  const openEditor = () => {
    setDraftSystem(activeVerObj?.systemInstruction ?? "");
    setDraftUser(activeVerObj?.userPromptTemplate ?? "");
    setDraftTemp(activeVerObj?.temperature ?? 0.15);
    setDraftNotes("");
    setEditing(true);
    setShowPromptText(true);
  };

  const handleSaveAndRun = async () => {
    if (draftSystem.trim().length < 20) {
      toast.error("System instruction must be at least 20 characters.");
      return;
    }
    setSavingVersion(true);
    try {
      await onSaveNewVersionAndRun({
        systemInstruction: draftSystem,
        userPromptTemplate: draftUser,
        temperature: draftTemp,
        changeNotes: draftNotes.trim() || "Edited in Prompt Lab",
      });
      setEditing(false);
    } finally {
      setSavingVersion(false);
    }
  };

  const handleRate = async (stars: number) => {
    if (!runState?.runId) return;
    setRatingBusy(true);
    try {
      await onRateRun(runState.runId, stars);
    } finally {
      setRatingBusy(false);
    }
  };

  return (
    <article className="border-border bg-card flex h-full flex-col overflow-hidden rounded-2xl border shadow-2xs">
      {/* Column Header */}
      <div className="border-border bg-muted/35 space-y-2.5 border-b p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-foreground truncate font-serif text-base font-semibold tracking-tight">
              {template.name}
            </h2>
            <p className="text-muted-foreground line-clamp-1 text-xs">{template.description}</p>
          </div>
          {runState?.isCustomVariant && <Badge variant="warning">Draft Variant</Badge>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor={`ver-${template.slug}`} className="sr-only">
              Select version for {template.name}
            </label>
            <select
              id={`ver-${template.slug}`}
              value={selectedVersionNumber}
              disabled={loading || editing}
              onChange={(e) => onSelectVersion(Number(e.target.value))}
              className="border-input bg-background text-foreground h-7 rounded-md border px-2 font-mono text-xs"
            >
              {template.versions.map((v) => (
                <option key={v.id} value={v.version}>
                  v{v.version} ({v.versionTag}){v.version === template.activeVersion ? " ★" : ""}
                </option>
              ))}
            </select>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => setShowPromptText((prev) => !prev)}
            >
              {showPromptText ? (
                <ChevronUp className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3.5" aria-hidden="true" />
              )}
              Prompt
            </Button>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={loading}
              onClick={editing ? () => setEditing(false) : openEditor}
            >
              {editing ? (
                <>
                  <X className="size-3" aria-hidden="true" />
                  Close
                </>
              ) : (
                <>
                  <Edit3 className="size-3" aria-hidden="true" />
                  Edit
                </>
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="subtle"
              className="h-7 px-2.5 text-xs"
              isLoading={loading}
              onClick={() => void onRunColumn()}
            >
              <Play className="size-3" aria-hidden="true" />
              Run
            </Button>
          </div>
        </div>
      </div>

      {/* Collapsible Prompt Text / Inline Version Editor */}
      {showPromptText && (
        <div className="border-border bg-background/75 space-y-3 border-b p-4 text-xs">
          {editing ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor={`sys-${template.slug}`}
                  className="text-muted-foreground font-semibold uppercase"
                >
                  System Instruction
                </label>
                <textarea
                  id={`sys-${template.slug}`}
                  rows={6}
                  value={draftSystem}
                  onChange={(e) => setDraftSystem(e.target.value)}
                  className="border-input bg-card text-foreground focus-visible:outline-ring w-full rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed focus-visible:outline-2"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`usr-${template.slug}`}
                  className="text-muted-foreground font-semibold uppercase"
                >
                  User Template
                </label>
                <textarea
                  id={`usr-${template.slug}`}
                  rows={3}
                  value={draftUser}
                  onChange={(e) => setDraftUser(e.target.value)}
                  className="border-input bg-card text-foreground focus-visible:outline-ring w-full rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed focus-visible:outline-2"
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-[110px_1fr]">
                <div className="space-y-1">
                  <label
                    htmlFor={`temp-${template.slug}`}
                    className="text-muted-foreground font-semibold uppercase"
                  >
                    Temp
                  </label>
                  <input
                    id={`temp-${template.slug}`}
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draftTemp}
                    onChange={(e) => setDraftTemp(Number(e.target.value))}
                    className="border-input bg-card h-8 w-full rounded-md border px-2 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor={`notes-${template.slug}`}
                    className="text-muted-foreground font-semibold uppercase"
                  >
                    Version Notes
                  </label>
                  <input
                    id={`notes-${template.slug}`}
                    type="text"
                    placeholder="What changed in this version?"
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    className="border-input bg-card h-8 w-full rounded-md border px-2.5 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  disabled={loading || savingVersion}
                  onClick={() =>
                    void onRunColumn({
                      systemInstruction: draftSystem,
                      userPromptTemplate: draftUser,
                      temperature: draftTemp,
                    })
                  }
                >
                  <Play className="size-3" aria-hidden="true" />
                  Test Draft
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 text-xs"
                  isLoading={savingVersion}
                  disabled={loading}
                  onClick={() => void handleSaveAndRun()}
                >
                  <Save className="size-3" aria-hidden="true" />
                  Save v{(template.versions[0]?.version ?? 1) + 1} &amp; Re-run
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-primary font-mono text-[11px] font-semibold">
                  v{activeVerObj?.version} ({activeVerObj?.versionTag}) · temp{" "}
                  {activeVerObj?.temperature}
                </span>
                <CopyButton
                  text={activeVerObj?.systemInstruction ?? ""}
                  label="Copy"
                  variant="ghost"
                  className="h-6 px-2 text-[11px]"
                />
              </div>
              <pre className="border-border bg-muted/40 text-muted-foreground max-h-40 overflow-auto rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                {activeVerObj?.systemInstruction}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Metrics & Rating Strip */}
      {runState && !loading && (
        <div className="border-border bg-muted/20 space-y-2 border-b px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="text-foreground inline-flex items-center gap-1">
                <Clock className="text-primary size-3" aria-hidden="true" />
                {runState.latencyMs}ms
              </span>
              <span>·</span>
              <span title={`${runState.promptTokens} prompt + ${runState.outputTokens} output`}>
                {runState.totalTokens} tok
              </span>
              <span>·</span>
              <Badge variant="outline" className="font-mono text-[10px]">
                {runState.routePath}
              </Badge>
            </div>

            <Badge
              variant={
                runState.completeness.score >= 80
                  ? "verified"
                  : runState.completeness.score >= 50
                    ? "warning"
                    : "destructive"
              }
            >
              Completeness {runState.completeness.score}%
            </Badge>
          </div>

          {/* 1–5 Star User Rating */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-muted-foreground text-[11px]">Your rating:</span>
            <div
              role="radiogroup"
              aria-label={`Rate ${template.name} output from 1 to 5 stars`}
              className="inline-flex items-center gap-0.5"
            >
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = (runState.userRating ?? 0) >= star;
                return (
                  <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={runState.userRating === star}
                    aria-label={`${star} star${star === 1 ? "" : "s"}`}
                    disabled={ratingBusy}
                    onClick={() => void handleRate(star)}
                    className="focus-visible:outline-ring cursor-pointer rounded p-0.5 transition-transform hover:scale-110 focus-visible:outline-2 disabled:opacity-60"
                  >
                    <Star
                      className={cn(
                        "size-3.5 transition-colors",
                        filled
                          ? "fill-warning text-warning"
                          : "text-muted-foreground/45 hover:text-warning"
                      )}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
              {runState.userRating && (
                <span className="text-muted-foreground ml-1 font-mono text-[11px]">
                  {runState.userRating}/5
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Diff / Unique Captures Highlight Box */}
      {showDiffHighlights && diffColumn && runState?.status === "ok" && !loading && (
        <div className="border-primary/20 bg-primary-subtle/30 space-y-2 border-b px-4 py-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-primary-subtle-foreground inline-flex items-center gap-1.5 font-semibold">
              <Sparkles className="size-3.5" aria-hidden="true" />
              Uniquely Captured ({diffColumn.uniqueSignals.length})
            </span>
            <span className="text-muted-foreground font-mono text-[10px]">
              {diffColumn.sharedSignals.length} shared
            </span>
          </div>

          {diffColumn.uniqueSignals.length === 0 ? (
            <p className="text-muted-foreground text-[11px] italic">
              All captured items overlapped with the other prompts.
            </p>
          ) : (
            <ul className="space-y-1">
              {diffColumn.uniqueSignals.slice(0, 5).map((sig) => (
                <li
                  key={sig.id}
                  className="border-primary/20 bg-highlight/45 text-foreground rounded-md border px-2 py-1 text-[11px] leading-snug"
                >
                  <span className="text-primary font-mono font-semibold">[{sig.category}]</span>{" "}
                  {sig.label}
                </li>
              ))}
              {diffColumn.uniqueSignals.length > 5 && (
                <li className="text-muted-foreground text-[10px]">
                  +{diffColumn.uniqueSignals.length - 5} more unique captures
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      {/* Main Output Body */}
      <div className="flex-1 p-4">
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-5/6" />
            <Skeleton className="h-20 w-full rounded-lg" />
          </div>
        ) : !runState ? (
          <div className="text-muted-foreground flex h-48 flex-col items-center justify-center gap-2 text-center text-xs">
            <Sparkles className="text-primary/60 size-5" aria-hidden="true" />
            <p>Click Run above (or Run All 3 Prompts) to evaluate this prompt.</p>
          </div>
        ) : runState.status === "error" ? (
          <div
            role="alert"
            className="border-destructive/30 bg-destructive-subtle/60 text-destructive-subtle-foreground space-y-2 rounded-xl border p-3.5 text-xs"
          >
            <p className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              Run failed
            </p>
            <p>{runState.errorMessage}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="border-border bg-muted inline-flex rounded-md border p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setViewMode("formatted")}
                  className={cn(
                    "cursor-pointer rounded px-2 py-0.5 font-medium",
                    viewMode === "formatted"
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground"
                  )}
                >
                  Readable
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("json")}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 font-medium",
                    viewMode === "json"
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground"
                  )}
                >
                  <Code2 className="size-3" aria-hidden="true" />
                  JSON
                </button>
              </div>

              <CopyButton
                text={JSON.stringify(runState.output, null, 2)}
                label="Copy JSON"
                variant="ghost"
                className="h-7 px-2 text-[11px]"
              />
            </div>

            {viewMode === "json" ? (
              <pre className="border-border bg-muted/35 text-foreground max-h-[420px] overflow-auto rounded-lg border p-3 font-mono text-[11px] leading-relaxed">
                {JSON.stringify(runState.output, null, 2)}
              </pre>
            ) : (
              <FormattedPromptOutput slug={template.slug} output={runState.output} />
            )}

            {/* Completeness Breakdown Checklist */}
            {runState.completeness.breakdown.length > 0 && (
              <div className="border-border/70 space-y-1 border-t pt-3">
                <p className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
                  Completeness Checks
                </p>
                <ul className="space-y-1 text-[11px]">
                  {runState.completeness.breakdown.map((check) => (
                    <li key={check.label} className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground inline-flex items-center gap-1.5">
                        {check.met ? (
                          <CheckCircle2
                            className="text-verified size-3 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertCircle
                            className="text-warning size-3 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span>{check.label}</span>
                      </span>
                      <span className="text-muted-foreground font-mono text-[10px]">
                        {check.met ? `+${check.weight}` : "0"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function FormattedPromptOutput({ slug, output }: { slug: BuiltInPromptSlug; output: unknown }) {
  if (!output || typeof output !== "object") return null;
  const data = output as Record<string, unknown>;

  if (slug === "document-summarisation") {
    const keyPoints = Array.isArray(data.keyPoints)
      ? (data.keyPoints as {
          title: string;
          detail: string;
          sourceReference?: { location?: string };
        }[])
      : [];
    const fy = data.firstYearExplanation as { overview?: string; analogy?: string } | undefined;

    return (
      <div className="max-h-[420px] space-y-3 overflow-auto pr-1 text-xs leading-relaxed">
        <div>
          <p className="text-foreground font-semibold">Short Summary</p>
          <p className="text-muted-foreground mt-0.5">{String(data.shortSummary ?? "")}</p>
        </div>
        {fy?.overview && (
          <div className="border-primary/20 bg-primary-subtle/25 rounded-lg border p-2.5">
            <p className="text-primary-subtle-foreground font-semibold">First-Year Explanation</p>
            <p className="text-foreground mt-0.5">{fy.overview}</p>
            {fy.analogy && (
              <p className="text-muted-foreground mt-1">
                <strong>Analogy:</strong> {fy.analogy}
              </p>
            )}
          </div>
        )}
        {keyPoints.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-foreground font-semibold">Key Points ({keyPoints.length})</p>
            <ul className="space-y-1.5">
              {keyPoints.map((kp, i) => (
                <li key={i} className="border-border/70 bg-muted/25 rounded-lg border p-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-foreground font-medium">{kp.title}</span>
                    {kp.sourceReference?.location && (
                      <Badge variant="citation">{kp.sourceReference.location}</Badge>
                    )}
                  </div>
                  <p className="text-muted-foreground mt-0.5">{kp.detail}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  if (slug === "image-understanding") {
    const transcribed = Array.isArray(data.transcribedText)
      ? (data.transcribedText as { region: string; text: string; legibility: string }[])
      : [];
    const visuals = Array.isArray(data.visualInterpretations)
      ? (data.visualInterpretations as {
          title: string;
          elementType: string;
          interpretation: string;
        }[])
      : [];
    const uncertainties = Array.isArray(data.uncertainties)
      ? (data.uncertainties as { region: string; issue: string }[])
      : [];

    return (
      <div className="max-h-[420px] space-y-3 overflow-auto pr-1 text-xs leading-relaxed">
        <div className="flex items-center justify-between gap-2">
          <p className="text-foreground font-semibold">Visual Description</p>
          <Badge variant="outline">{String(data.overallLegibility ?? "—")}</Badge>
        </div>
        <p className="text-muted-foreground">{String(data.imageDescription ?? "")}</p>

        {transcribed.length > 0 && (
          <div className="space-y-1">
            <p className="text-foreground font-semibold">Transcribed Text ({transcribed.length})</p>
            {transcribed.map((t, i) => (
              <div key={i} className="border-border/70 bg-muted/25 rounded-lg border p-2">
                <span className="text-primary font-mono text-[10px]">[{t.region}]</span>{" "}
                <span className="text-foreground">{t.text}</span>
              </div>
            ))}
          </div>
        )}

        {visuals.length > 0 && (
          <div className="space-y-1">
            <p className="text-foreground font-semibold">Diagrams / Charts ({visuals.length})</p>
            {visuals.map((v, i) => (
              <div key={i} className="border-border/70 bg-muted/25 rounded-lg border p-2">
                <p className="text-foreground font-medium">
                  {v.title} ({v.elementType})
                </p>
                <p className="text-muted-foreground">{v.interpretation}</p>
              </div>
            ))}
          </div>
        )}

        {uncertainties.length > 0 && (
          <div className="border-warning/30 bg-warning-subtle/40 text-warning-subtle-foreground rounded-lg border p-2.5">
            <p className="font-semibold">Uncertainties ({uncertainties.length})</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {uncertainties.map((u, i) => (
                <li key={i}>
                  <strong>[{u.region}]</strong> {u.issue}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  // information-extraction
  const categories: { key: string; label: string }[] = [
    { key: "deadlines", label: "Deadlines" },
    { key: "dates", label: "Dates" },
    { key: "definitions", label: "Definitions" },
    { key: "formulas", label: "Formulas" },
    { key: "gradingCriteria", label: "Grading" },
    { key: "actionItems", label: "Action Items" },
    { key: "names", label: "Names" },
  ];

  return (
    <div className="max-h-[420px] space-y-2.5 overflow-auto pr-1 text-xs leading-relaxed">
      {categories.map(({ key, label }) => {
        const list = Array.isArray(data[key]) ? (data[key] as Record<string, unknown>[]) : [];
        if (list.length === 0) return null;
        return (
          <div key={key} className="border-border/70 bg-muted/25 space-y-1 rounded-lg border p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-foreground font-semibold">{label}</span>
              <Badge variant="secondary" className="font-mono text-[10px]">
                {list.length}
              </Badge>
            </div>
            <ul className="text-muted-foreground space-y-1">
              {list.map((entry, idx) => {
                const headline = String(
                  entry.term ??
                    entry.deliverable ??
                    entry.name ??
                    entry.component ??
                    entry.action ??
                    entry.dateText ??
                    ""
                );
                const detail = String(
                  entry.definition ??
                    entry.dueDate ??
                    entry.expression ??
                    entry.weight ??
                    entry.event ??
                    entry.roleOrContext ??
                    ""
                );
                return (
                  <li key={idx}>
                    <strong className="text-foreground">{headline}</strong>
                    {detail ? ` — ${detail}` : ""}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
