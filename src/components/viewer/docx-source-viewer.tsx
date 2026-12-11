"use client";

import * as React from "react";
import { FileSpreadsheet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { findBestQuoteMatch } from "@/lib/verification";
import type { ActiveSourceReference, SourceUnitView } from "@/components/viewer/types";

function renderWithHighlight(text: string, quote?: string) {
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

export function DocxSourceViewer({
  units,
  activeReference,
}: {
  units: SourceUnitView[];
  activeReference: ActiveSourceReference | null;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const sectionRefs = React.useRef<Record<number, HTMLElement | null>>({});
  const [focusedUnit, setFocusedUnit] = React.useState<number | null>(null);
  const [lastSyncedRef, setLastSyncedRef] = React.useState<ActiveSourceReference | null>(null);

  if (activeReference !== lastSyncedRef) {
    setLastSyncedRef(activeReference);
    if (activeReference?.pageNumber) {
      setFocusedUnit(activeReference.pageNumber);
    }
  }

  React.useEffect(() => {
    if (!activeReference) return;
    const markEl = containerRef.current?.querySelector<HTMLElement>(
      '[data-source-highlight="true"]'
    );
    if (markEl) {
      markEl.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const target = activeReference.pageNumber;
    if (target && sectionRefs.current[target]) {
      sectionRefs.current[target]?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [activeReference]);

  if (units.length === 0) {
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center p-8 text-sm">
        Document sections will appear here once parsing completes.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Section Jump Strip */}
      <div className="border-border bg-muted/40 flex items-center gap-2 overflow-x-auto border-b px-3 py-2">
        <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
          <FileSpreadsheet className="size-3" aria-hidden="true" />
          {units.length} {units.length === 1 ? "Section" : "Sections"}
        </Badge>
        <div className="flex items-center gap-1">
          {units.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => {
                setFocusedUnit(u.unitIndex);
                sectionRefs.current[u.unitIndex]?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                });
              }}
              className={cn(
                "shrink-0 cursor-pointer rounded-md px-2 py-1 font-mono text-[11px] transition-colors",
                focusedUnit === u.unitIndex
                  ? "bg-primary-subtle text-primary-subtle-foreground font-semibold"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
            >
              §{u.unitIndex}
            </button>
          ))}
        </div>
      </div>

      {/* Editorial Reader */}
      <div ref={containerRef} className="bg-muted/40 flex-1 space-y-5 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-2xl space-y-4">
          {units.map((unit) => {
            const isHighlightedSection = focusedUnit === unit.unitIndex;
            const paragraphs = unit.textContent.split(/\n{2,}/).filter(Boolean);

            return (
              <section
                key={unit.id}
                ref={(el) => {
                  sectionRefs.current[unit.unitIndex] = el;
                }}
                className={cn(
                  "bg-card rounded-xl border p-5 shadow-2xs transition-colors",
                  isHighlightedSection ? "border-primary ring-primary/15 ring-2" : "border-border"
                )}
              >
                <div className="border-border/60 mb-3 flex items-center justify-between gap-2 border-b pb-2">
                  <h3 className="text-foreground font-serif text-base font-semibold">
                    {unit.unitLabel}
                  </h3>
                  <span className="text-muted-foreground font-mono text-[11px]">
                    Section {unit.unitIndex}
                  </span>
                </div>
                <div className="text-foreground/90 space-y-3 font-serif text-[0.9375rem] leading-relaxed">
                  {paragraphs.map((para, idx) => (
                    <p key={`${unit.id}-p-${idx}`}>
                      {renderWithHighlight(para, activeReference?.quote)}
                    </p>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
