"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Command,
  FileUp,
  FlaskConical,
  HelpCircle,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "studylens_onboarding_tour_v1_completed";

interface TourStep {
  badge: string;
  title: string;
  description: string;
  highlights: string[];
  ctaLabel: string;
  ctaHref: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TOUR_STEPS: TourStep[] = [
  {
    badge: "Step 1 of 5 · Welcome",
    title: "Welcome to your private StudyLens workspace",
    description:
      "Every document, citation, and course folder you upload is isolated strictly to your account—backed by local storage and server-side multimodal AI.",
    highlights: [
      "Zero hallucination policy: unreadable scans are flagged honestly as unclear",
      "Switch freely between Warm Paper light mode and Quiet Ink dark mode",
      "Export or permanently delete all your files anytime from Settings",
    ],
    ctaLabel: "Explore Dashboard",
    ctaHref: "/dashboard",
    icon: Sparkles,
  },
  {
    badge: "Step 2 of 5 · Multi-Format Upload",
    title: "Upload PDFs, Word docs, PPTX slides, or whiteboard photos",
    description:
      "Drag and drop up to 20MB files on New Document or Dashboard Quick Upload. Digital files route down the fast text path; scanned PDFs and photos automatically take the Gemini Vision OCR path.",
    highlights: [
      "Automatic quality indicator: Readable, Partially readable, or Poor",
      "Handles blurry/rotated photos, empty pages, and password-locked PDFs safely",
      "Live SSE status tracker with per-step retry on partial failures",
    ],
    ctaLabel: "Go to New Document",
    ctaHref: "/documents/new",
    icon: FileUp,
  },
  {
    badge: "Step 3 of 5 · Source Verification",
    title: "Click any claim to verify it against the original source",
    description:
      "In the split-pane document viewer, every key point, date, deadline, formula, and grading rule links directly to its highlighted page, slide, section, or image region.",
    highlights: [
      "Mark each extracted fact as Verified, Needs review, or Incorrect",
      "Switch explanations between Simple, Standard, and Detailed reading levels",
      "Track review progress in the Verification Summary panel",
    ],
    ctaLabel: "Open Document Library",
    ctaHref: "/library",
    icon: ShieldCheck,
  },
  {
    badge: "Step 4 of 5 · Prompt Lab & Test Cases",
    title: "Compare prompts side by side and run ground-truth benchmarks",
    description:
      "Use Prompt Lab to compare all three prompts with cross-prompt diff highlights or benchmark multiple AI assistants. Run the 5 bundled Test Cases to verify accuracy and catch hallucinations.",
    highlights: [
      "Edit prompt templates, save immutable new versions, and rate runs (1–5 stars)",
      "5 bundled sample files in /samples with automated accuracy scoring",
      "Live React Flow Workflow diagram showing real throughput & stage logs",
    ],
    ctaLabel: "Open Test Cases",
    ctaHref: "/test-cases",
    icon: FlaskConical,
  },
  {
    badge: "Step 5 of 5 · Automation & ⌘K",
    title: "Automate exports and navigate everywhere with ⌘K",
    description:
      "After each document finishes processing, StudyLens automatically organises Markdown & JSON outputs into course folders, updates a master XLSX/CSV index, and optionally syncs Google Sheets.",
    highlights: [
      "Press ⌘K (or Ctrl+K) anywhere to search summaries, extracted facts, and pages",
      "Browse and download single files or a complete ZIP archive in Automation",
      "You can reopen this tour anytime from the top bar",
    ],
    ctaLabel: "Configure Automation",
    ctaHref: "/automation",
    icon: Zap,
  },
];

export function OnboardingTour() {
  const [open, setOpen] = React.useState(false);
  const [stepIndex, setStepIndex] = React.useState(0);

  // Auto-open once for first-time visitors (deferred to avoid synchronous setState in effect)
  React.useEffect(() => {
    try {
      const done = window.localStorage.getItem(STORAGE_KEY);
      if (done === "true") return;
      const timer = setTimeout(() => {
        setOpen(true);
      }, 450);
      return () => clearTimeout(timer);
    } catch {
      return undefined;
    }
  }, []);

  const markComplete = React.useCallback((showToast = false) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, "true");
    } catch {
      // ignore storage quota errors
    }
    setOpen(false);
    if (showToast) {
      toast.success("Onboarding tour complete", {
        description: "Press ⌘K anytime to jump to any document or tool.",
      });
    }
  }, []);

  const handleOpenManual = () => {
    setStepIndex(0);
    setOpen(true);
  };

  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={handleOpenManual}
        aria-label="Open workspace onboarding tour"
        title="Workspace Tour"
        className="text-muted-foreground hover:text-foreground size-9"
      >
        <HelpCircle className="size-4" aria-hidden="true" />
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) markComplete(false);
          else setOpen(true);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader className="space-y-2">
            <div className="flex items-center justify-between gap-2 pr-6">
              <Badge variant="subtle" className="gap-1.5">
                <Icon className="size-3.5" aria-hidden="true" />
                {step.badge}
              </Badge>
              <div className="flex items-center gap-1" aria-label="Tour progress">
                {TOUR_STEPS.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Jump to step ${idx + 1}`}
                    onClick={() => setStepIndex(idx)}
                    className={cn(
                      "h-1.5 rounded-full transition-all",
                      idx === stepIndex ? "bg-primary w-5" : "bg-muted-foreground/30 w-1.5"
                    )}
                  />
                ))}
              </div>
            </div>

            <DialogTitle className="font-serif text-xl">{step.title}</DialogTitle>
            <DialogDescription className="text-sm leading-relaxed">
              {step.description}
            </DialogDescription>
          </DialogHeader>

          <ul className="bg-muted/35 space-y-2 rounded-lg border p-3.5 text-xs">
            {step.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2
                  className="text-verified mt-0.5 size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span className="leading-relaxed">{item}</span>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="link"
              size="sm"
              asChild
              className="h-auto px-0 text-xs"
              onClick={() => markComplete(false)}
            >
              <Link href={step.ctaHref}>
                {stepIndex === 4 ? (
                  <Command className="mr-1 size-3.5" aria-hidden="true" />
                ) : (
                  <ClipboardCheck className="mr-1 size-3.5" aria-hidden="true" />
                )}
                {step.ctaLabel} →
              </Link>
            </Button>
          </div>

          <DialogFooter className="flex-row items-center justify-between gap-2 border-t pt-3 sm:justify-between">
            <Button type="button" variant="ghost" size="sm" onClick={() => markComplete(false)}>
              Skip Tour
            </Button>

            <div className="flex items-center gap-2">
              {!isFirst && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                >
                  <ArrowLeft className="mr-1 size-3.5" aria-hidden="true" />
                  Back
                </Button>
              )}

              {isLast ? (
                <Button type="button" size="sm" onClick={() => markComplete(true)}>
                  Get Started
                  <CheckCircle2 className="ml-1.5 size-3.5" aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                >
                  Next
                  <ArrowRight className="ml-1 size-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
