"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  FileText,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { GUIDED_DEMO_STEPS, type DemoWorkspaceStatus } from "@/lib/demo-mode/types";

interface DemoModeContextValue {
  status: DemoWorkspaceStatus;
  busyAction: "load" | "reset" | "clear" | null;
  dockMinimized: boolean;
  setDockMinimized: React.Dispatch<React.SetStateAction<boolean>>;
  activateDemo: () => Promise<void>;
  resetDemo: () => Promise<void>;
  exitDemo: () => Promise<void>;
}

const DemoModeContext = React.createContext<DemoModeContextValue | null>(null);

export function useDemoMode(): DemoModeContextValue {
  const ctx = React.useContext(DemoModeContext);
  if (!ctx) {
    throw new Error("useDemoMode must be used inside DemoModeProvider");
  }
  return ctx;
}

export function DemoModeProvider({
  initialStatus,
  children,
}: {
  initialStatus: DemoWorkspaceStatus;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [status, setStatus] = React.useState<DemoWorkspaceStatus>(initialStatus);
  const [busyAction, setBusyAction] = React.useState<"load" | "reset" | "clear" | null>(null);
  const [dockMinimized, setDockMinimized] = React.useState<boolean>(false);

  const runAction = React.useCallback(
    async (action: "load" | "reset" | "clear") => {
      setBusyAction(action);
      try {
        const res = await fetch("/api/demo-mode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload?.error?.message || "Demo Mode request failed.");
        }

        const nextStatus = payload.data.status as DemoWorkspaceStatus;
        setStatus(nextStatus);

        if (action === "load") {
          setDockMinimized(false);
          toast.success("Demo Mode ready — 5 sample documents preloaded", {
            description:
              "All results, citations, Prompt Lab runs, test cases, automation exports, and workflow metrics are loaded.",
          });
          router.push("/documents/new");
          router.refresh();
        } else if (action === "reset") {
          setDockMinimized(false);
          toast.success("Demo workspace reset to pristine state", {
            description: "All 5 sample documents and walkthrough data have been freshly reloaded.",
          });
          router.push("/documents/new");
          router.refresh();
        } else {
          toast.info("Demo Mode exited", {
            description:
              "All demo-tagged sample documents and temporary demo outputs were removed.",
          });
          router.push("/dashboard");
          router.refresh();
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not update Demo Mode.");
      } finally {
        setBusyAction(null);
      }
    },
    [router]
  );

  const value = React.useMemo<DemoModeContextValue>(
    () => ({
      status,
      busyAction,
      dockMinimized,
      setDockMinimized,
      activateDemo: () => runAction("load"),
      resetDemo: () => runAction("reset"),
      exitDemo: () => runAction("clear"),
    }),
    [status, busyAction, dockMinimized, runAction]
  );

  return <DemoModeContext.Provider value={value}>{children}</DemoModeContext.Provider>;
}

export function DemoModeHeaderButton() {
  const { status, busyAction, dockMinimized, setDockMinimized, activateDemo } = useDemoMode();

  if (status.active) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setDockMinimized((prev) => !prev)}
        aria-pressed={!dockMinimized}
        className="border-primary/40 bg-primary-subtle/70 text-primary-subtle-foreground hover:bg-primary-subtle gap-1.5"
        title={dockMinimized ? "Show Guided Demo Path bar" : "Minimize Guided Demo Path bar"}
      >
        <Clapperboard className="text-primary size-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Demo Mode</span>
        <Badge
          variant="secondary"
          className="bg-primary/15 text-primary h-4 px-1.5 text-[10px] font-semibold"
        >
          {status.loadedCount}/{status.totalSamples}
        </Badge>
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={busyAction !== null}
      onClick={() => void activateDemo()}
      className="gap-1.5"
      title="Preload all 5 sample documents with instant processed results & guided walkthrough"
    >
      {busyAction === "load" ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Clapperboard className="text-primary size-3.5" aria-hidden="true" />
      )}
      <span className="hidden sm:inline">
        {busyAction === "load" ? "Preloading 5 samples…" : "Demo Mode"}
      </span>
    </Button>
  );
}

const SAMPLE_SHORT_LABELS: Record<string, string> = {
  "clean-pdf-lecture-notes": "1. Clean PDF",
  "scanned-pdf-syllabus": "2. Scanned Syllabus",
  "docx-assignment-brief": "3. DOCX Brief",
  "pptx-slides-with-diagrams": "4. PPTX Slides",
  "blurry-whiteboard-timetable": "5. Blurry Whiteboard",
};

function GuidedDemoPathDockInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { status, busyAction, dockMinimized, setDockMinimized, resetDemo, exitDemo } =
    useDemoMode();

  const currentStepIndex = React.useMemo(() => {
    const idx = GUIDED_DEMO_STEPS.findIndex((step) => step.matchesPath(pathname, searchParams));
    return idx >= 0 ? idx : 0;
  }, [pathname, searchParams]);

  const activeStep = GUIDED_DEMO_STEPS[currentStepIndex];

  if (!status.active) {
    return null;
  }

  const prevStep = currentStepIndex > 0 ? GUIDED_DEMO_STEPS[currentStepIndex - 1] : null;
  const nextStep =
    currentStepIndex < GUIDED_DEMO_STEPS.length - 1
      ? GUIDED_DEMO_STEPS[currentStepIndex + 1]
      : null;

  const isOnDocumentPage = pathname.startsWith("/documents/") && pathname !== "/documents/new";
  const currentTab = searchParams.get("tab") === "extracted" ? "extracted" : "summary";

  if (dockMinimized) {
    return (
      <div className="fixed right-4 bottom-20 z-40 lg:bottom-4">
        <div className="border-primary/35 bg-card/95 flex items-center gap-2 rounded-full border px-3 py-1.5 shadow-lg backdrop-blur-md">
          <Clapperboard className="text-primary size-3.5" aria-hidden="true" />
          <span className="text-xs font-semibold">
            Guided Demo · {activeStep.stepNumber}/7 {activeStep.shortLabel}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6 rounded-full"
            aria-label="Expand Guided Demo Path bar"
            onClick={() => setDockMinimized(false)}
          >
            <ChevronUp className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    );
  }

  // Sort sample quick-jump buttons in canonical 1..5 order
  const orderedSamples = [
    "clean-pdf-lecture-notes",
    "scanned-pdf-syllabus",
    "docx-assignment-brief",
    "pptx-slides-with-diagrams",
    "blurry-whiteboard-timetable",
  ]
    .map((slug) => status.documents.find((d) => d.slug === slug))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  return (
    <aside
      aria-label="Guided Demo Path"
      className="pointer-events-none fixed inset-x-3 bottom-16 z-40 flex justify-center lg:inset-x-6 lg:bottom-4"
    >
      <div className="border-primary/35 bg-card/95 pointer-events-auto w-full max-w-5xl rounded-2xl border shadow-xl backdrop-blur-md">
        {/* Top Row: Step Pills + Controls */}
        <div className="border-border/70 flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-4">
          <div className="flex items-center gap-2">
            <span className="bg-primary/12 text-primary inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
              <Sparkles className="size-3" aria-hidden="true" />
              Guided Demo
            </span>
            <nav aria-label="Demo walkthrough steps" className="flex flex-wrap items-center gap-1">
              {GUIDED_DEMO_STEPS.map((step, index) => {
                const isCurrent = index === currentStepIndex;
                const isVisited = index < currentStepIndex;
                return (
                  <Link
                    key={step.id}
                    href={step.getHref(status)}
                    aria-current={isCurrent ? "step" : undefined}
                    className={cn(
                      "focus-visible:outline-ring inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                      isCurrent
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : isVisited
                          ? "bg-secondary text-foreground hover:bg-accent"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    {isVisited && !isCurrent ? (
                      <Check className="text-primary size-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <span className="font-mono text-[10px] opacity-80">{step.stepNumber}.</span>
                    )}
                    <span>{step.shortLabel}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              disabled={!prevStep || busyAction !== null}
              onClick={() => prevStep && router.push(prevStep.getHref(status))}
              aria-label="Previous demo step"
            >
              <ArrowLeft className="size-3" aria-hidden="true" />
              <span className="hidden md:inline">Prev</span>
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 px-2.5 text-xs"
              disabled={!nextStep || busyAction !== null}
              onClick={() => nextStep && router.push(nextStep.getHref(status))}
              aria-label="Next demo step"
            >
              <span>{nextStep ? `Next: ${nextStep.shortLabel}` : "Tour Complete"}</span>
              {nextStep && <ArrowRight className="size-3" aria-hidden="true" />}
            </Button>

            <span className="bg-border mx-0.5 h-4 w-px" aria-hidden="true" />

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              disabled={busyAction !== null}
              onClick={() => void resetDemo()}
              title="Reset all 5 sample documents, verification states, and walkthrough metrics"
            >
              {busyAction === "reset" ? (
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="size-3" aria-hidden="true" />
              )}
              <span>Reset</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-destructive size-7"
              disabled={busyAction !== null}
              onClick={() => void exitDemo()}
              title="Exit Demo Mode and clear demo-tagged sample documents"
              aria-label="Exit Demo Mode and clear sample data"
            >
              {busyAction === "clear" ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="size-3.5" aria-hidden="true" />
              )}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground size-7"
              onClick={() => setDockMinimized(true)}
              title="Minimize Guided Demo bar"
              aria-label="Minimize Guided Demo bar"
            >
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Bottom Row: Talking Point Cue + Sample Document Quick Switcher */}
        <div className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="min-w-0 flex-1">
            <p className="text-foreground text-xs font-semibold">
              Step {activeStep.stepNumber}: {activeStep.title}
            </p>
            <p className="text-muted-foreground line-clamp-1 text-[11px]">
              {activeStep.talkingPoint}
            </p>
          </div>

          {orderedSamples.length > 0 && (
            <div className="flex shrink-0 flex-wrap items-center gap-1">
              <span className="text-muted-foreground mr-1 hidden text-[10px] font-semibold tracking-wider uppercase xl:inline">
                Samples:
              </span>
              {orderedSamples.map((doc) => {
                const isActiveDoc = isOnDocumentPage && pathname === `/documents/${doc.id}`;
                return (
                  <Link
                    key={doc.id}
                    href={`/documents/${doc.id}?tab=${currentTab}`}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
                      isActiveDoc
                        ? "border-primary/50 bg-primary-subtle text-primary-subtle-foreground"
                        : "border-border/80 bg-background/70 text-muted-foreground hover:text-foreground hover:bg-accent"
                    )}
                    title={doc.title}
                  >
                    <FileText className="size-2.5 shrink-0" aria-hidden="true" />
                    <span>{SAMPLE_SHORT_LABELS[doc.slug] ?? doc.filename}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

export function GuidedDemoPathDock() {
  return (
    <React.Suspense fallback={null}>
      <GuidedDemoPathDockInner />
    </React.Suspense>
  );
}
