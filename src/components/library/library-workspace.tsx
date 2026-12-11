"use client";

import * as React from "react";
import Link from "next/link";
import {
  Archive,
  CheckSquare,
  ExternalLink,
  FileImage,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Filter,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  Search,
  Square,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/layout/empty-state";
import { QualityBadge } from "@/components/workspace/quality-badge";
import { cn } from "@/lib/utils";
import type { LibraryCollectionOption, LibraryDocumentDTO } from "@/lib/library/types";

interface LibraryWorkspaceProps {
  initialDocuments: LibraryDocumentDTO[];
  initialAllTags: string[];
  collections: LibraryCollectionOption[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDocIcon(type: LibraryDocumentDTO["type"]) {
  switch (type) {
    case "PPTX":
      return FileSpreadsheet;
    case "IMAGE":
      return FileImage;
    default:
      return FileText;
  }
}

export function LibraryWorkspace({
  initialDocuments,
  initialAllTags,
  collections,
}: LibraryWorkspaceProps) {
  const [documents, setDocuments] = React.useState<LibraryDocumentDTO[]>(initialDocuments);
  const [allTags, setAllTags] = React.useState<string[]>(initialAllTags);
  const [viewMode, setViewMode] = React.useState<"grid" | "list">("grid");

  // Filters
  const [searchInput, setSearchInput] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("ALL");
  const [courseFilter, setCourseFilter] = React.useState("ALL");
  const [qualityFilter, setQualityFilter] = React.useState("ALL");
  const [dateRange, setDateRange] = React.useState<"ALL" | "24H" | "7D" | "30D">("ALL");
  const [tagFilter, setTagFilter] = React.useState("ALL");
  const [sortBy, setSortBy] = React.useState<"newest" | "oldest" | "title">("newest");

  const [loading, setLoading] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [bulkWorking, setBulkWorking] = React.useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);

  // Inline tag editor state
  const [editingTagDocId, setEditingTagDocId] = React.useState<string | null>(null);
  const [newTagValue, setNewTagValue] = React.useState("");
  const [savingTagDocId, setSavingTagDocId] = React.useState<string | null>(null);

  const isInitialMount = React.useRef(true);

  const fetchFiltered = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchInput.trim()) params.set("q", searchInput.trim());
      if (typeFilter !== "ALL") params.set("type", typeFilter);
      if (courseFilter !== "ALL") params.set("course", courseFilter);
      if (qualityFilter !== "ALL") params.set("quality", qualityFilter);
      if (dateRange !== "ALL") params.set("dateRange", dateRange);
      if (tagFilter !== "ALL") params.set("tag", tagFilter);
      if (sortBy !== "newest") params.set("sort", sortBy);

      const res = await fetch(`/api/library?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to query library.");
      const data = await res.json();
      setDocuments(data.documents ?? []);
      setAllTags(data.allTags ?? []);
      setSelectedIds((prev) => {
        const visibleSet = new Set((data.documents ?? []).map((d: LibraryDocumentDTO) => d.id));
        const next = new Set<string>();
        for (const id of prev) {
          if (visibleSet.has(id)) next.add(id);
        }
        return next;
      });
    } catch (err) {
      toast.error("Library search failed", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setLoading(false);
    }
  }, [courseFilter, dateRange, qualityFilter, searchInput, sortBy, tagFilter, typeFilter]);

  // Debounced live fetch whenever filters or search change
  React.useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void fetchFiltered();
    }, 220);
    return () => clearTimeout(timer);
  }, [fetchFiltered]);

  const hasActiveFilters =
    searchInput.trim().length > 0 ||
    typeFilter !== "ALL" ||
    courseFilter !== "ALL" ||
    qualityFilter !== "ALL" ||
    dateRange !== "ALL" ||
    tagFilter !== "ALL";

  const clearAllFilters = () => {
    setSearchInput("");
    setTypeFilter("ALL");
    setCourseFilter("ALL");
    setQualityFilter("ALL");
    setDateRange("ALL");
    setTagFilter("ALL");
    setSortBy("newest");
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    documents.length > 0 && documents.every((doc) => selectedIds.has(doc.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(documents.map((d) => d.id)));
    }
  };

  const handleUpdateTags = async (doc: LibraryDocumentDTO, nextTags: string[]) => {
    setSavingTagDocId(doc.id);
    try {
      const res = await fetch(`/api/documents/${doc.id}/tags`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: nextTags }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to update tags.");

      const savedTags: string[] = data.tags ?? [];
      setDocuments((prev) =>
        prev.map((item) => (item.id === doc.id ? { ...item, tags: savedTags } : item))
      );
      setAllTags((prev) => {
        const set = new Set(prev);
        savedTags.forEach((t) => set.add(t));
        return Array.from(set).sort((a, b) => a.localeCompare(b));
      });
    } catch (err) {
      toast.error("Could not update tags", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setSavingTagDocId(null);
    }
  };

  const handleAddTagSubmit = async (doc: LibraryDocumentDTO) => {
    const clean = newTagValue.trim();
    if (!clean) {
      setEditingTagDocId(null);
      return;
    }
    await handleUpdateTags(doc, [...doc.tags, clean]);
    setNewTagValue("");
    setEditingTagDocId(null);
  };

  const handleBulkExport = async () => {
    if (selectedIds.size === 0) return;
    setBulkWorking(true);
    try {
      const res = await fetch("/api/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export",
          documentIds: Array.from(selectedIds),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error?.message ?? "Bulk export failed.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `studylens-export-${selectedIds.size}-docs.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${selectedIds.size} document(s) as ZIP`);
    } catch (err) {
      toast.error("Bulk export failed", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setBulkWorking(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setBulkWorking(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await fetch("/api/documents/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          documentIds: ids,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Bulk delete failed.");

      const deletedSet = new Set(ids);
      setDocuments((prev) => prev.filter((d) => !deletedSet.has(d.id)));
      setSelectedIds(new Set());
      setConfirmDeleteOpen(false);
      toast.success(`Deleted ${data.deletedCount ?? ids.length} document(s)`);
    } catch (err) {
      toast.error("Bulk delete failed", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setBulkWorking(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Search & View Toolbar */}
      <Card>
        <CardContent className="space-y-3.5 p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search titles, summaries, key points, deadlines, formulas, definitions…"
                aria-label="Search library across summaries and extracted data"
                className="border-input bg-background focus-visible:ring-ring w-full rounded-lg border py-2 pr-9 pl-9 text-sm focus-visible:ring-2 focus-visible:outline-none"
              />
              {loading && (
                <Loader2 className="text-muted-foreground absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin" />
              )}
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Sort documents"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "newest" | "oldest" | "title")}
                className="border-input bg-background rounded-lg border px-2.5 py-2 text-xs font-medium"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="title">Title (A–Z)</option>
              </select>

              <div
                role="group"
                aria-label="Library view mode"
                className="bg-muted inline-flex rounded-lg p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => setViewMode("grid")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                    viewMode === "grid"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <LayoutGrid className="size-3.5" aria-hidden="true" />
                  Grid
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "list"}
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                    viewMode === "list"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <List className="size-3.5" aria-hidden="true" />
                  List
                </button>
              </div>
            </div>
          </div>

          {/* Filter Dropdown Row */}
          <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
            <span className="text-muted-foreground inline-flex items-center gap-1 font-medium">
              <Filter className="size-3.5" aria-hidden="true" />
              Filters:
            </span>

            <select
              aria-label="Filter by document format"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="border-input bg-background rounded-md border px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Types</option>
              <option value="PDF">PDF</option>
              <option value="DOCX">DOCX</option>
              <option value="PPTX">PPTX</option>
              <option value="IMAGE">Image</option>
            </select>

            <select
              aria-label="Filter by course"
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="border-input bg-background rounded-md border px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Courses</option>
              <option value="UNASSIGNED">Unassigned</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.documentCount})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by upload date"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as "ALL" | "24H" | "7D" | "30D")}
              className="border-input bg-background rounded-md border px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Any Date</option>
              <option value="24H">Last 24 hours</option>
              <option value="7D">Last 7 days</option>
              <option value="30D">Last 30 days</option>
            </select>

            <select
              aria-label="Filter by readability quality"
              value={qualityFilter}
              onChange={(e) => setQualityFilter(e.target.value)}
              className="border-input bg-background rounded-md border px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Quality Levels</option>
              <option value="READABLE">Readable</option>
              <option value="PARTIALLY_READABLE">Partially readable</option>
              <option value="POOR">Poor</option>
            </select>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearAllFilters}
                className="h-7 px-2 text-xs"
              >
                <X className="mr-1 size-3" />
                Reset
              </Button>
            )}
          </div>

          {/* Tag Filter Chips */}
          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
              <span className="text-muted-foreground inline-flex items-center gap-1 font-medium">
                <Tag className="size-3" aria-hidden="true" />
                Tags:
              </span>
              <button
                type="button"
                onClick={() => setTagFilter("ALL")}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                  tagFilter === "ALL"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                All
              </button>
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setTagFilter(tagFilter === tag ? "ALL" : tag)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                    tagFilter === tag
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Selection & Bulk Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <button
            type="button"
            onClick={toggleSelectAll}
            disabled={documents.length === 0}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 font-medium disabled:opacity-50"
          >
            {allVisibleSelected ? (
              <CheckSquare className="text-primary size-4" />
            ) : (
              <Square className="size-4" />
            )}
            {allVisibleSelected ? "Deselect all" : `Select all (${documents.length})`}
          </button>

          <span className="text-muted-foreground">
            Showing <strong className="text-foreground">{documents.length}</strong> document
            {documents.length === 1 ? "" : "s"}
          </span>
        </div>

        {selectedIds.size > 0 && (
          <div className="bg-primary/10 border-primary/25 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5">
            <span className="text-primary font-mono text-xs font-semibold">
              {selectedIds.size} selected
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={bulkWorking}
              onClick={() => void handleBulkExport()}
              className="h-7 text-xs"
            >
              {bulkWorking ? (
                <Loader2 className="mr-1.5 size-3 animate-spin" />
              ) : (
                <Archive className="mr-1.5 size-3" />
              )}
              Export ZIP
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={bulkWorking}
              onClick={() => setConfirmDeleteOpen(true)}
              className="h-7 text-xs"
            >
              <Trash2 className="mr-1.5 size-3" />
              Delete
            </Button>
          </div>
        )}
      </div>

      {/* Results: Empty, Grid, or List */}
      {documents.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-6" />}
          title={hasActiveFilters ? "No matching documents" : "Your library is empty"}
          description={
            hasActiveFilters
              ? "Try broadening your search terms or clearing active type, course, date, quality, or tag filters."
              : "Upload lecture notes, syllabi, slide decks, or whiteboard photos to build your searchable academic library."
          }
          action={
            hasActiveFilters ? (
              <Button size="sm" variant="outline" onClick={clearAllFilters}>
                Clear all filters
              </Button>
            ) : (
              <Button size="sm" asChild>
                <Link href="/documents/new">
                  <FilePlus2 className="mr-1.5 size-4" />
                  Upload New Document
                </Link>
              </Button>
            )
          }
        />
      ) : viewMode === "grid" ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {documents.map((doc) => {
            const Icon = formatDocIcon(doc.type);
            const isSelected = selectedIds.has(doc.id);
            return (
              <Card
                key={doc.id}
                className={cn(
                  "flex flex-col transition-all",
                  isSelected ? "border-primary ring-primary/20 ring-2" : "hover:border-primary/40"
                )}
              >
                <CardHeader className="space-y-2 pb-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSelect(doc.id)}
                        aria-label={`Select ${doc.title}`}
                        className="text-muted-foreground hover:text-primary mt-0.5 shrink-0"
                      >
                        {isSelected ? (
                          <CheckSquare className="text-primary size-4" />
                        ) : (
                          <Square className="size-4" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <Link
                          href={`/documents/${doc.id}`}
                          className="text-foreground hover:text-primary line-clamp-1 text-sm font-semibold hover:underline"
                        >
                          {doc.title}
                        </Link>
                        <CardDescription className="truncate font-mono text-[11px]">
                          {doc.originalFilename}
                        </CardDescription>
                      </div>
                    </div>

                    <Badge variant="outline" className="shrink-0 gap-1 font-mono text-[10px]">
                      <Icon className="size-3" />
                      {doc.type}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <QualityBadge rating={doc.qualityRating} />
                    {doc.collection && (
                      <Badge variant="subtle" className="text-[10.5px]">
                        {doc.collection.name}
                      </Badge>
                    )}
                    {doc.requiresVisionOcr && (
                      <Badge variant="warning" className="text-[10px]">
                        Vision OCR
                      </Badge>
                    )}
                    <span className="text-muted-foreground font-mono text-[10.5px]">
                      {doc.pageCount} {doc.type === "PPTX" ? "slides" : "pages"} ·{" "}
                      {formatBytes(doc.sizeBytes)}
                    </span>
                  </div>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-0">
                  <div className="space-y-2">
                    {doc.matchSnippet && (
                      <div className="border-primary/30 bg-primary/5 rounded-md border px-2.5 py-1.5 text-[11px] leading-relaxed">
                        <span className="text-primary font-semibold">Match: </span>
                        <span className="font-mono">{doc.matchSnippet}</span>
                      </div>
                    )}

                    {doc.shortSummary ? (
                      <p className="text-muted-foreground line-clamp-3 text-xs leading-relaxed">
                        {doc.shortSummary}
                      </p>
                    ) : (
                      <p className="text-muted-foreground text-xs italic">Status: {doc.status}</p>
                    )}
                  </div>

                  {/* Tags & Footer */}
                  <div className="space-y-2.5 border-t pt-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {doc.tags.map((tag) => (
                        <span
                          key={tag}
                          className="bg-muted text-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px]"
                        >
                          #{tag}
                          <button
                            type="button"
                            aria-label={`Remove tag ${tag}`}
                            disabled={savingTagDocId === doc.id}
                            onClick={() =>
                              void handleUpdateTags(
                                doc,
                                doc.tags.filter((t) => t !== tag)
                              )
                            }
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <X className="size-2.5" />
                          </button>
                        </span>
                      ))}

                      {editingTagDocId === doc.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleAddTagSubmit(doc);
                          }}
                          className="inline-flex items-center gap-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={newTagValue}
                            onChange={(e) => setNewTagValue(e.target.value)}
                            onBlur={() => void handleAddTagSubmit(doc)}
                            placeholder="exam-1"
                            className="border-input bg-background w-24 rounded border px-1.5 py-0.5 text-[11px]"
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTagDocId(doc.id);
                            setNewTagValue("");
                          }}
                          className="text-muted-foreground hover:text-primary inline-flex items-center gap-0.5 rounded-full border border-dashed px-2 py-0.5 text-[10.5px]"
                        >
                          <Plus className="size-2.5" />
                          Tag
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground font-mono">
                        {new Date(doc.createdAt).toLocaleDateString()}
                        {doc.totalCitations > 0 &&
                          ` · ${doc.verifiedCount}/${doc.totalCitations} verified`}
                      </span>
                      <Link
                        href={`/documents/${doc.id}`}
                        className="text-primary inline-flex items-center gap-1 font-medium hover:underline"
                      >
                        Open
                        <ExternalLink className="size-3" />
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        /* List View */
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-muted/50 text-muted-foreground border-b">
                  <th className="w-10 px-3 py-2.5">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="px-3 py-2.5 font-medium">Document &amp; Summary</th>
                  <th className="px-3 py-2.5 font-medium">Course &amp; Tags</th>
                  <th className="px-3 py-2.5 font-medium">Type / Quality</th>
                  <th className="px-3 py-2.5 font-medium">Verification</th>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {documents.map((doc) => {
                  const isSelected = selectedIds.has(doc.id);
                  return (
                    <tr
                      key={doc.id}
                      className={cn(
                        "align-top transition-colors",
                        isSelected ? "bg-primary/5" : "hover:bg-muted/20"
                      )}
                    >
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSelect(doc.id)}
                          aria-label={`Select ${doc.title}`}
                          className="text-muted-foreground hover:text-primary"
                        >
                          {isSelected ? (
                            <CheckSquare className="text-primary size-4" />
                          ) : (
                            <Square className="size-4" />
                          )}
                        </button>
                      </td>

                      <td className="max-w-md px-3 py-3">
                        <Link
                          href={`/documents/${doc.id}`}
                          className="text-foreground hover:text-primary font-semibold hover:underline"
                        >
                          {doc.title}
                        </Link>
                        <div className="text-muted-foreground font-mono text-[11px]">
                          {doc.originalFilename} · {formatBytes(doc.sizeBytes)}
                        </div>
                        {doc.matchSnippet && (
                          <div className="text-primary mt-1 font-mono text-[11px]">
                            Match: {doc.matchSnippet}
                          </div>
                        )}
                        {doc.shortSummary && (
                          <p className="text-muted-foreground mt-1 line-clamp-2 text-[11.5px]">
                            {doc.shortSummary}
                          </p>
                        )}
                      </td>

                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          {doc.collection ? (
                            <Badge variant="subtle" className="text-[10.5px]">
                              {doc.collection.name}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground text-[11px]">Unassigned</span>
                          )}
                          {doc.tags.map((tag) => (
                            <Badge key={tag} variant="outline" className="text-[10px]">
                              #{tag}
                            </Badge>
                          ))}
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[10.5px]">
                            {doc.type}
                          </Badge>
                          <QualityBadge rating={doc.qualityRating} />
                        </div>
                      </td>

                      <td className="px-3 py-3 font-mono text-[11px] whitespace-nowrap">
                        {doc.totalCitations > 0
                          ? `${doc.verifiedCount}/${doc.totalCitations} verified`
                          : doc.status}
                      </td>

                      <td className="text-muted-foreground px-3 py-3 font-mono text-[11px] whitespace-nowrap">
                        {new Date(doc.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Bulk Delete Confirmation Dialog */}
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {selectedIds.size} selected document(s)?</DialogTitle>
            <DialogDescription>
              This permanently removes the selected documents, parsed pages, extracted facts,
              citations, and stored files from your local StudyLens workspace.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={bulkWorking}
              onClick={() => setConfirmDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={bulkWorking}
              onClick={() => void handleBulkDelete()}
            >
              {bulkWorking ? "Deleting…" : `Delete ${selectedIds.size} Document(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
