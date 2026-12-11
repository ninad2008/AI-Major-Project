"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Archive,
  ClipboardCheck,
  FilePlus2,
  FileText,
  FlaskConical,
  GitBranch,
  Home,
  LayoutDashboard,
  Library,
  Loader2,
  Moon,
  Palette,
  Search,
  Settings,
  Sun,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { LibraryDocumentDTO } from "@/lib/library/types";

interface PaletteItem {
  id: string;
  group: "Documents" | "Navigation" | "Actions";
  title: string;
  subtitle?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords: string;
  onSelect: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [docs, setDocs] = React.useState<LibraryDocumentDTO[]>([]);
  const [searchingDocs, setSearchingDocs] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);

  const loadDocuments = React.useCallback(async (q: string) => {
    setSearchingDocs(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/library?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setDocs((data.documents ?? []).slice(0, 6));
    } catch {
      // ignore transient network errors in palette
    } finally {
      setSearchingDocs(false);
    }
  }, []);

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      if (nextOpen) {
        setQuery("");
        setActiveIndex(0);
        void loadDocuments("");
      }
    },
    [loadDocuments]
  );

  // Global Cmd+K / Ctrl+K keyboard shortcut
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuery("");
            setActiveIndex(0);
            void loadDocuments("");
          }
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loadDocuments]);

  // Debounced live search across documents, summaries & extracted data
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    setActiveIndex(0);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void loadDocuments(nextQuery);
    }, 180);
  };

  React.useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const navigate = React.useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router]
  );

  const items = React.useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();

    const docItems: PaletteItem[] = docs.map((doc) => ({
      id: `doc-${doc.id}`,
      group: "Documents",
      title: doc.title,
      subtitle: doc.matchSnippet ?? doc.shortSummary ?? doc.originalFilename,
      badge: doc.type,
      icon: FileText,
      keywords: `${doc.title} ${doc.originalFilename} ${doc.tags.join(" ")}`,
      onSelect: () => navigate(`/documents/${doc.id}`),
    }));

    const navBase: PaletteItem[] = [
      {
        id: "nav-dashboard",
        group: "Navigation",
        title: "Dashboard",
        subtitle: "Recent documents, stats, items needing review, quick upload",
        icon: LayoutDashboard,
        keywords: "dashboard home overview stats review",
        onSelect: () => navigate("/dashboard"),
      },
      {
        id: "nav-new",
        group: "Navigation",
        title: "New Document",
        subtitle: "Upload PDFs, DOCX, PPTX, or scanned images",
        icon: FilePlus2,
        keywords: "upload new document pdf docx pptx scan ocr",
        onSelect: () => navigate("/documents/new"),
      },
      {
        id: "nav-library",
        group: "Navigation",
        title: "Library",
        subtitle: "Search summaries & extracted data, filter by course/tags",
        icon: Library,
        keywords: "library documents search tags bulk export",
        onSelect: () => navigate("/library"),
      },
      {
        id: "nav-prompt-lab",
        group: "Navigation",
        title: "Prompt Lab",
        subtitle: "Compare 3 prompts side by side & compare AI assistants",
        icon: FlaskConical,
        keywords: "prompt lab diff compare models gemini",
        onSelect: () => navigate("/prompt-lab"),
      },
      {
        id: "nav-test-cases",
        group: "Navigation",
        title: "Test Cases",
        subtitle: "Run 5 ground-truth benchmarks with hallucination checks",
        icon: ClipboardCheck,
        keywords: "test cases benchmark accuracy ground truth samples",
        onSelect: () => navigate("/test-cases"),
      },
      {
        id: "nav-workflow",
        group: "Navigation",
        title: "Workflow",
        subtitle: "Live interactive React Flow pipeline diagram & logs",
        icon: GitBranch,
        keywords: "workflow pipeline diagram react flow logs svg png",
        onSelect: () => navigate("/workflow"),
      },
      {
        id: "nav-automation",
        group: "Navigation",
        title: "Automation",
        subtitle: "Course folder exports, master XLSX/CSV & Google Sheets sync",
        icon: Zap,
        keywords: "automation export xlsx csv sheets zip folders",
        onSelect: () => navigate("/automation"),
      },
      {
        id: "nav-settings",
        group: "Navigation",
        title: "Settings",
        subtitle: "Configure AI assistant profiles & environment status",
        icon: Settings,
        keywords: "settings models providers api keys theme",
        onSelect: () => navigate("/settings"),
      },
      {
        id: "nav-marketing",
        group: "Navigation",
        title: "Marketing Home",
        subtitle: "Public landing page",
        icon: Home,
        keywords: "home landing page marketing",
        onSelect: () => navigate("/"),
      },
      {
        id: "nav-design",
        group: "Navigation",
        title: "Design System Preview",
        subtitle: "Typography, colors & accessible UI components",
        icon: Palette,
        keywords: "design system preview ui components",
        onSelect: () => navigate("/design-preview"),
      },
    ];
    const navItems = navBase.filter(
      (item) => !q || item.title.toLowerCase().includes(q) || item.keywords.includes(q)
    );

    const actionBase: PaletteItem[] = [
      {
        id: "act-theme",
        group: "Actions",
        title: resolvedTheme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode",
        subtitle: "Toggle academic paper / quiet ink-slate theme",
        icon: resolvedTheme === "dark" ? Sun : Moon,
        keywords: "theme dark light mode appearance toggle",
        onSelect: () => {
          setTheme(resolvedTheme === "dark" ? "light" : "dark");
          setOpen(false);
        },
      },
      {
        id: "act-zip",
        group: "Actions",
        title: "Download All Automation Outputs (ZIP)",
        subtitle: "Archive of /outputs folders and master spreadsheets",
        icon: Archive,
        keywords: "download zip export outputs archive",
        onSelect: () => {
          setOpen(false);
          const a = document.createElement("a");
          a.href = "/api/automation/files/zip";
          document.body.appendChild(a);
          a.click();
          a.remove();
        },
      },
    ];
    const actionItems = actionBase.filter(
      (item) => !q || item.title.toLowerCase().includes(q) || item.keywords.includes(q)
    );

    return [...docItems, ...navItems, ...actionItems];
  }, [docs, navigate, query, resolvedTheme, setTheme]);

  const safeActiveIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (items.length > 0) setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length > 0) setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      items[safeActiveIndex]?.onSelect();
    }
  };

  const groups: Array<PaletteItem["group"]> = ["Documents", "Navigation", "Actions"];

  return (
    <>
      <button
        type="button"
        onClick={() => handleOpenChange(true)}
        aria-label="Open command palette (Cmd+K)"
        className="border-border bg-muted/40 text-muted-foreground hover:bg-accent hover:text-foreground hidden items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors md:inline-flex"
      >
        <Search className="size-3.5" aria-hidden="true" />
        <span>Search…</span>
        <kbd className="bg-background border-border rounded border px-1.5 py-0.5 font-mono text-[10px]">
          ⌘K
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
          <DialogTitle className="sr-only">StudyLens Command Palette</DialogTitle>

          <div className="border-border flex items-center border-b px-3.5 py-3">
            <Search className="text-muted-foreground mr-2.5 size-4 shrink-0" aria-hidden="true" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Search documents, summaries, extracted facts, or jump to a page…"
              className="placeholder:text-muted-foreground flex-1 bg-transparent text-sm outline-none"
            />
            {searchingDocs && <Loader2 className="text-muted-foreground size-4 animate-spin" />}
          </div>

          <div
            className="max-h-[400px] overflow-y-auto p-2"
            role="listbox"
            aria-label="Command results"
          >
            {items.length === 0 ? (
              <div className="text-muted-foreground py-10 text-center text-xs">
                No matching documents, pages, or commands for &ldquo;{query}&rdquo;.
              </div>
            ) : (
              groups.map((groupName) => {
                const groupItems = items.filter((item) => item.group === groupName);
                if (groupItems.length === 0) return null;

                return (
                  <div key={groupName} className="mb-2 last:mb-0">
                    <p className="text-muted-foreground px-2.5 py-1.5 text-[10.5px] font-semibold tracking-wider uppercase">
                      {groupName}
                    </p>
                    <div className="space-y-0.5">
                      {groupItems.map((item) => {
                        const globalIdx = items.indexOf(item);
                        const isActive = globalIdx === safeActiveIndex;
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setActiveIndex(globalIdx)}
                            onClick={item.onSelect}
                            className={cn(
                              "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
                              isActive ? "bg-primary/10 text-primary" : "hover:bg-muted/60"
                            )}
                          >
                            <Icon
                              className="mt-0.5 size-4 shrink-0 opacity-80"
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-medium">{item.title}</span>
                                {item.badge && (
                                  <Badge
                                    variant="outline"
                                    className="shrink-0 font-mono text-[10px]"
                                  >
                                    {item.badge}
                                  </Badge>
                                )}
                              </div>
                              {item.subtitle && (
                                <p className="text-muted-foreground line-clamp-1 text-xs">
                                  {item.subtitle}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="border-border bg-muted/30 text-muted-foreground flex items-center justify-between border-t px-3.5 py-2 text-[11px]">
            <span>Use ↑↓ to navigate · Enter to open · Esc to close</span>
            <span className="font-mono">StudyLens ⌘K</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
