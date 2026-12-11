"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Presentation, StickyNote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { findBestQuoteMatch } from "@/lib/verification";
import type { ActiveSourceReference, SourceUnitView } from "@/components/viewer/types";

function renderHighlightedLines(text: string, quote?: string) {
  const match = findBestQuoteMatch(text, quote);
  if (!match) return text;

  return (
    <>
      {text.slice(0, match.start)}
      <mark
        data-source-highlight="true"
        className="bg-highlight text-highlight-foreground rounded-xs px-0.5 ring-1 ring-amber-500/50"
      >
        {text.slice(match.start, match.end)}
      </mark>
      {text.slice(match.end)}
    </>
  );
}

export function SlideDeckViewer({
  units,
  activeReference,
}: {
  units: SourceUnitView[];
  activeReference: ActiveSourceReference | null;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const [slideIdx, setSlideIdx] = React.useState(0);
  const [lastSyncedRef, setLastSyncedRef] = React.useState<ActiveSourceReference | null>(null);

  if (activeReference !== lastSyncedRef) {
    setLastSyncedRef(activeReference);
    const target = activeReference?.pageNumber;
    if (target && units.length > 0) {
      setSlideIdx(Math.min(Math.max(target - 1, 0), units.length - 1));
    }
  }

  React.useEffect(() => {
    if (!activeReference) return;
    const markEl = containerRef.current?.querySelector<HTMLElement>(
      '[data-source-highlight="true"]'
    );
    if (markEl) {
      markEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeReference, slideIdx]);

  if (units.length === 0) {
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center p-8 text-sm">
        Slides will appear here once parsing completes.
      </div>
    );
  }

  const current = units[slideIdx] ?? units[0];
  const speakerNotes =
    typeof current.metadata?.speakerNotes === "string" ? current.metadata.speakerNotes : "";
  const bodyWithoutNotes = current.textContent.replace(/\n?\[Speaker Notes\][\s\S]*$/i, "").trim();
  const lines = bodyWithoutNotes.split("\n").filter(Boolean);
  const slideTitle = lines[0] ?? current.unitLabel;
  const bullets = lines.slice(1);

  return (
    <div className="flex h-full flex-col">
      {/* Slide Toolbar */}
      <div className="border-border bg-muted/40 flex items-center justify-between gap-2 border-b px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            disabled={slideIdx <= 0}
            onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
            aria-label="Previous slide"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <span className="text-muted-foreground px-2 font-mono text-xs">
            Slide <strong className="text-foreground">{slideIdx + 1}</strong> / {units.length}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            disabled={slideIdx >= units.length - 1}
            onClick={() => setSlideIdx((i) => Math.min(units.length - 1, i + 1))}
            aria-label="Next slide"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <Badge variant="outline" className="font-mono text-[11px]">
          <Presentation className="size-3" aria-hidden="true" />
          Deck View
        </Badge>
      </div>

      {/* Main Slide Canvas */}
      <div ref={containerRef} className="bg-muted/50 flex-1 space-y-4 overflow-auto p-5">
        <article
          aria-label={`Slide ${slideIdx + 1}`}
          className="border-border bg-card mx-auto flex aspect-[16/10] w-full max-w-2xl flex-col justify-between rounded-xl border p-6 shadow-sm sm:p-8"
        >
          <div className="space-y-4">
            <div className="border-border/70 flex items-center justify-between gap-2 border-b pb-3">
              <h3 className="text-foreground font-serif text-xl font-semibold tracking-tight sm:text-2xl">
                {renderHighlightedLines(slideTitle, activeReference?.quote)}
              </h3>
              <span className="text-muted-foreground shrink-0 font-mono text-xs">
                #{current.unitIndex}
              </span>
            </div>

            {bullets.length > 0 ? (
              <ul className="text-foreground/90 space-y-2.5 text-sm leading-relaxed">
                {bullets.map((line, i) => (
                  <li key={`${current.id}-b-${i}`} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="bg-primary mt-2 size-1.5 shrink-0 rounded-full"
                    />
                    <span>{renderHighlightedLines(line, activeReference?.quote)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm italic">
                Visual slide — no body text extracted.
              </p>
            )}
          </div>

          <div className="border-border/60 text-muted-foreground flex items-center justify-between border-t pt-3 text-[11px]">
            <span>{current.unitLabel}</span>
            <span className="font-mono">
              Slide {slideIdx + 1} of {units.length}
            </span>
          </div>
        </article>

        {speakerNotes && (
          <div className="border-border bg-card/80 mx-auto max-w-2xl rounded-xl border p-4">
            <p className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
              <StickyNote className="text-primary size-3.5" aria-hidden="true" />
              Speaker Notes
            </p>
            <p className="text-muted-foreground text-xs leading-relaxed whitespace-pre-wrap">
              {renderHighlightedLines(speakerNotes, activeReference?.quote)}
            </p>
          </div>
        )}
      </div>

      {/* Compact Slide Strip */}
      <div className="border-border bg-card flex gap-1.5 overflow-x-auto border-t px-3 py-2">
        {units.map((unit, idx) => (
          <button
            key={unit.id}
            type="button"
            onClick={() => setSlideIdx(idx)}
            aria-current={idx === slideIdx ? "true" : undefined}
            className={cn(
              "shrink-0 cursor-pointer rounded-md border px-2.5 py-1 font-mono text-xs transition-colors",
              idx === slideIdx
                ? "border-primary bg-primary-subtle text-primary-subtle-foreground font-semibold"
                : "border-border bg-background text-muted-foreground hover:bg-accent"
            )}
          >
            {idx + 1}
          </button>
        ))}
      </div>
    </div>
  );
}
