"use client";

import * as React from "react";
import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  Clock,
  FileSearch,
  Filter,
  GraduationCap,
  Quote,
  Search,
  Sigma,
  User,
  BookMarked,
  X,
} from "lucide-react";

import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import {
  makeExtractedItemKey,
  scoreToConfidenceTier,
  type ItemVerificationStatus,
  type VerifiableItemEntry,
} from "@/lib/verification";
import {
  extractUnitNumberFromLocation,
  type ActiveSourceReference,
} from "@/components/viewer/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/layout/empty-state";
import { ConfidenceBadge } from "@/components/workspace/confidence-badge";
import { VerificationControl } from "@/components/workspace/verification-control";
import { cn } from "@/lib/utils";

type ExtractionCategoryKey =
  "dates" | "deadlines" | "names" | "definitions" | "formulas" | "gradingCriteria" | "actionItems";

interface NormalizedExtractedRow {
  id: string;
  itemKey: string;
  category: ExtractionCategoryKey;
  categoryLabel: string;
  primary: string;
  secondary: string;
  extractionStatus: "found" | "unclear";
  location: string;
  region: string;
  quote: string;
  confidence: number;
}

const CATEGORY_META: Record<
  ExtractionCategoryKey,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  dates: { label: "Dates", icon: Calendar },
  deadlines: { label: "Deadlines", icon: Clock },
  names: { label: "Names", icon: User },
  definitions: { label: "Definitions", icon: BookMarked },
  formulas: { label: "Formulas", icon: Sigma },
  gradingCriteria: { label: "Grading", icon: GraduationCap },
  actionItems: { label: "Action Items", icon: CheckSquare },
};

const CATEGORY_ORDER: ExtractionCategoryKey[] = [
  "deadlines",
  "dates",
  "definitions",
  "formulas",
  "gradingCriteria",
  "actionItems",
  "names",
];

function flattenExtraction(data: InformationExtractionOutput): NormalizedExtractedRow[] {
  const rows: NormalizedExtractedRow[] = [];

  data.dates.forEach((item, idx) =>
    rows.push({
      id: `date-${idx}`,
      itemKey: makeExtractedItemKey("dates", idx),
      category: "dates",
      categoryLabel: "Dates",
      primary: item.dateText,
      secondary: item.event,
      extractionStatus: item.status,
      location: item.sourceReference.location,
      region: item.sourceReference.region,
      quote: item.sourceReference.quote,
      confidence: item.confidence,
    })
  );

  data.deadlines.forEach((item, idx) =>
    rows.push({
      id: `deadline-${idx}`,
      itemKey: makeExtractedItemKey("deadlines", idx),
      category: "deadlines",
      categoryLabel: "Deadlines",
      primary: `${item.deliverable} — ${item.dueDate}`,
      secondary: item.weightOrPenalty,
      extractionStatus: item.status,
      location: item.sourceReference.location,
      region: item.sourceReference.region,
      quote: item.sourceReference.quote,
      confidence: item.confidence,
    })
  );

  data.names.forEach((item, idx) =>
    rows.push({
      id: `name-${idx}`,
      itemKey: makeExtractedItemKey("names", idx),
      category: "names",
      categoryLabel: "Names",
      primary: item.name,
      secondary: item.roleOrContext,
      extractionStatus: item.status,
      location: item.sourceReference.location,
      region: item.sourceReference.region,
      quote: item.sourceReference.quote,
      confidence: item.confidence,
    })
  );

  data.definitions.forEach((item, idx) =>
    rows.push({
      id: `def-${idx}`,
      itemKey: makeExtractedItemKey("definitions", idx),
      category: "definitions",
      categoryLabel: "Definitions",
      primary: item.term,
      secondary: item.definition,
      extractionStatus: item.status,
      location: item.sourceReference.location,
      region: item.sourceReference.region,
      quote: item.sourceReference.quote,
      confidence: item.confidence,
    })
  );

  data.formulas.forEach((item, idx) =>
    rows.push({
      id: `formula-${idx}`,
      itemKey: makeExtractedItemKey("formulas", idx),
      category: "formulas",
      categoryLabel: "Formulas",
      primary: `${item.name}: ${item.expression}`,
      secondary: item.variables,
      extractionStatus: item.status,
      location: item.sourceReference.location,
      region: item.sourceReference.region,
      quote: item.sourceReference.quote,
      confidence: item.confidence,
    })
  );

  data.gradingCriteria.forEach((item, idx) =>
    rows.push({
      id: `grading-${idx}`,
      itemKey: makeExtractedItemKey("gradingCriteria", idx),
      category: "gradingCriteria",
      categoryLabel: "Grading",
      primary: `${item.component} (${item.weight})`,
      secondary: item.description,
      extractionStatus: item.status,
      location: item.sourceReference.location,
      region: item.sourceReference.region,
      quote: item.sourceReference.quote,
      confidence: item.confidence,
    })
  );

  data.actionItems.forEach((item, idx) =>
    rows.push({
      id: `action-${idx}`,
      itemKey: makeExtractedItemKey("actionItems", idx),
      category: "actionItems",
      categoryLabel: "Action Items",
      primary: item.action,
      secondary: `${item.ownerOrAudience} · Due: ${item.dueReference}`,
      extractionStatus: item.status,
      location: item.sourceReference.location,
      region: item.sourceReference.region,
      quote: item.sourceReference.quote,
      confidence: item.confidence,
    })
  );

  return rows;
}

function buildMarkdownTable(
  rows: NormalizedExtractedRow[],
  verifications: Record<string, ItemVerificationStatus>
): string {
  const header =
    "| Category | Fact / Item | Details | Source | Confidence | Verification |\n| --- | --- | --- | --- | --- | --- |";
  const body = rows
    .map((r) => {
      const tier = scoreToConfidenceTier(r.confidence);
      const status = verifications[r.itemKey] ?? "UNREVIEWED";
      return `| ${r.categoryLabel} | ${r.primary.replace(/\|/g, "\\|")} | ${r.secondary.replace(/\|/g, "\\|")} | ${r.location} | ${tier} (${Math.round(r.confidence * 100)}%) | ${status} |`;
    })
    .join("\n");
  return `${header}\n${body}`;
}

export function ExtractedInfoTable({
  data,
  verifications,
  savingKeys,
  onSelectSource,
  onSetStatus,
}: {
  data: InformationExtractionOutput;
  verifications: Record<string, ItemVerificationStatus>;
  savingKeys: Set<string>;
  onSelectSource: (ref: ActiveSourceReference) => void;
  onSetStatus: (item: VerifiableItemEntry, nextStatus: ItemVerificationStatus) => void;
}) {
  const allRows = React.useMemo(() => flattenExtraction(data), [data]);
  const [selectedCategory, setSelectedCategory] = React.useState<"ALL" | ExtractionCategoryKey>(
    "ALL"
  );
  const [confidenceFilter, setConfidenceFilter] = React.useState<"all" | "HIGH" | "MEDIUM" | "LOW">(
    "all"
  );
  const [statusFilter, setStatusFilter] = React.useState<"all" | ItemVerificationStatus>("all");
  const [query, setQuery] = React.useState("");

  const countsByCategory = React.useMemo(
    () => ({
      dates: data.dates.length,
      deadlines: data.deadlines.length,
      names: data.names.length,
      definitions: data.definitions.length,
      formulas: data.formulas.length,
      gradingCriteria: data.gradingCriteria.length,
      actionItems: data.actionItems.length,
    }),
    [data]
  );

  const filteredRows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRows.filter((row) => {
      if (selectedCategory !== "ALL" && row.category !== selectedCategory) return false;
      const tier = scoreToConfidenceTier(row.confidence);
      if (confidenceFilter !== "all" && tier !== confidenceFilter) return false;
      const vStatus = verifications[row.itemKey] ?? "UNREVIEWED";
      if (statusFilter !== "all" && vStatus !== statusFilter) return false;
      if (q) {
        const haystack =
          `${row.categoryLabel} ${row.primary} ${row.secondary} ${row.location} ${row.quote}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, selectedCategory, confidenceFilter, statusFilter, query, verifications]);

  const grouped = React.useMemo(() => {
    return CATEGORY_ORDER.map((category) => ({
      category,
      meta: CATEGORY_META[category],
      rows: filteredRows.filter((r) => r.category === category),
    })).filter((g) => g.rows.length > 0);
  }, [filteredRows]);

  const markdownExport = React.useMemo(
    () => buildMarkdownTable(filteredRows, verifications),
    [filteredRows, verifications]
  );

  return (
    <div className="space-y-4">
      {/* Filter & Export Controls */}
      <div className="border-border bg-card space-y-3 rounded-xl border p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <label htmlFor="extracted-info-search" className="sr-only">
              Search extracted information
            </label>
            <input
              id="extracted-info-search"
              type="search"
              placeholder="Filter dates, deadlines, formulas, terms, or source quotes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:outline-ring h-9 w-full rounded-md border pr-8 pl-9 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search filter"
                className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CopyButton
              text={markdownExport}
              label="Copy Table"
              toastMessage="Extracted table copied as Markdown"
              disabled={filteredRows.length === 0}
            />
            <CopyButton
              text={JSON.stringify(data, null, 2)}
              label="Copy JSON"
              variant="ghost"
              toastMessage="Extracted JSON copied to clipboard"
            />
          </div>
        </div>

        {/* Category Filter Pills */}
        <div
          role="group"
          aria-label="Filter by category"
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => setSelectedCategory("ALL")}
            aria-pressed={selectedCategory === "ALL"}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
              selectedCategory === "ALL"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            All ({allRows.length})
          </button>

          {CATEGORY_ORDER.map((cat) => {
            const count = countsByCategory[cat];
            const Icon = CATEGORY_META[cat].icon;
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                aria-pressed={active}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                <Icon className="size-3" aria-hidden="true" />
                <span>{CATEGORY_META[cat].label}</span>
                <span className="font-mono text-[11px] opacity-80">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Confidence & Verification Filters */}
        <div className="border-border/70 flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-1">
              <Filter className="text-muted-foreground size-3.5" aria-hidden="true" />
              <span className="text-muted-foreground">Confidence:</span>
              {(["all", "HIGH", "MEDIUM", "LOW"] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setConfidenceFilter(tier)}
                  aria-pressed={confidenceFilter === tier}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors",
                    confidenceFilter === tier
                      ? "bg-primary-subtle text-primary-subtle-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  {tier === "all"
                    ? "All"
                    : tier === "HIGH"
                      ? "High"
                      : tier === "MEDIUM"
                        ? "Medium"
                        : "Low"}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-muted-foreground">Status:</span>
              {(
                [
                  { id: "all", label: "All" },
                  { id: "UNREVIEWED", label: "Unreviewed" },
                  { id: "VERIFIED", label: "Verified" },
                  { id: "NEEDS_REVIEW", label: "Needs review" },
                  { id: "INCORRECT", label: "Incorrect" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  aria-pressed={statusFilter === opt.id}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors",
                    statusFilter === opt.id
                      ? "bg-primary-subtle text-primary-subtle-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <span className="text-muted-foreground font-mono">
            Showing {filteredRows.length} of {allRows.length}
          </span>
        </div>
      </div>

      {/* Grouped Table Sections */}
      {grouped.length === 0 ? (
        <EmptyState
          compact
          icon={<Search className="size-5" />}
          title="No extracted items match your filters"
          description={
            allRows.length === 0
              ? "None of the seven structured categories were found in this source document."
              : "Try clearing the search query or resetting category/status filters."
          }
          action={
            allRows.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectedCategory("ALL");
                  setConfidenceFilter("all");
                  setStatusFilter("all");
                  setQuery("");
                }}
              >
                Reset Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => {
            const Icon = group.meta.icon;
            return (
              <div
                key={group.category}
                className="border-border bg-card overflow-hidden rounded-xl border shadow-2xs"
              >
                <div className="border-border bg-muted/45 flex items-center justify-between border-b px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Icon className="text-primary size-4" aria-hidden="true" />
                    <h3 className="text-foreground text-sm font-semibold">{group.meta.label}</h3>
                  </div>
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    {group.rows.length} {group.rows.length === 1 ? "item" : "items"}
                  </Badge>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-border/80 bg-muted/20 text-muted-foreground border-b text-[11px] font-semibold tracking-wide uppercase">
                        <th className="px-4 py-2.5">Extracted Fact &amp; Verification</th>
                        <th className="px-4 py-2.5">Origin</th>
                        <th className="px-4 py-2.5 text-right">Confidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-border/60 divide-y">
                      {group.rows.map((row) => {
                        const vStatus = verifications[row.itemKey] ?? "UNREVIEWED";
                        const confidenceTier = scoreToConfidenceTier(row.confidence);
                        const pageNumber = extractUnitNumberFromLocation(row.location);

                        const verifiableEntry: VerifiableItemEntry = {
                          itemKey: row.itemKey,
                          sourceTab: "extracted",
                          categoryLabel: row.categoryLabel,
                          title: row.primary,
                          detail: row.secondary,
                          location: row.location,
                          region: row.region,
                          quote: row.quote,
                          pageNumber,
                          confidenceScore: row.confidence,
                          confidenceTier,
                          status: vStatus,
                        };

                        const jumpToOrigin = () =>
                          onSelectSource({
                            location: row.location,
                            region: row.region,
                            quote: row.quote,
                            pageNumber,
                          });

                        return (
                          <tr
                            key={row.id}
                            className={cn(
                              "hover:bg-muted/25 align-top transition-colors",
                              vStatus === "INCORRECT" && "bg-destructive-subtle/20"
                            )}
                          >
                            <td className="px-4 py-3">
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="space-y-1">
                                    <button
                                      type="button"
                                      onClick={jumpToOrigin}
                                      className="text-foreground hover:text-primary cursor-pointer text-left font-medium underline-offset-4 hover:underline"
                                    >
                                      {row.primary}
                                    </button>
                                    {row.secondary && row.secondary !== "not found" && (
                                      <p className="text-muted-foreground text-xs leading-relaxed">
                                        {row.secondary}
                                      </p>
                                    )}
                                    {row.quote && row.quote !== "not found" && (
                                      <p className="text-muted-foreground inline-flex items-start gap-1.5 pt-0.5 font-serif text-xs">
                                        <Quote
                                          className="text-primary/70 mt-0.5 size-3 shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span>&ldquo;{row.quote}&rdquo;</span>
                                      </p>
                                    )}
                                  </div>
                                  <CopyButton
                                    iconOnly
                                    variant="ghost"
                                    className="text-muted-foreground size-7 shrink-0"
                                    text={`${row.primary} — ${row.secondary} (${row.location})`}
                                    label={`Copy ${row.primary}`}
                                  />
                                </div>

                                <VerificationControl
                                  compact
                                  itemLabel={row.primary}
                                  status={vStatus}
                                  saving={savingKeys.has(row.itemKey)}
                                  onChange={(nextStatus) =>
                                    onSetStatus(verifiableEntry, nextStatus)
                                  }
                                />
                              </div>
                            </td>

                            <td className="px-4 py-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={jumpToOrigin}
                                title="Click to scroll left viewer and highlight source"
                                className="border-primary/25 bg-primary-subtle text-primary-subtle-foreground hover:bg-primary/15 focus-visible:outline-ring inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors focus-visible:outline-2"
                              >
                                <FileSearch className="size-3" aria-hidden="true" />
                                {row.location}
                              </button>
                            </td>

                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <ConfidenceBadge score={row.confidence} tier={confidenceTier} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Honest Not-Found & Unclear Transparency Footer */}
      {(data.notFoundCategories.length > 0 || data.unclearFindings.length > 0) && (
        <div className="border-border bg-muted/35 space-y-2 rounded-xl border p-4 text-xs">
          {data.notFoundCategories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground font-medium">Not found in source:</span>
              {data.notFoundCategories.map((cat) => (
                <Badge key={cat} variant="outline" className="text-[11px]">
                  {CATEGORY_META[cat as ExtractionCategoryKey]?.label ?? cat}
                </Badge>
              ))}
            </div>
          )}
          {data.unclearFindings.length > 0 && (
            <div className="text-warning-subtle-foreground flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <p>
                <strong>Unclear regions:</strong> {data.unclearFindings.join("; ")}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
