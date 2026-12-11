"use client";

import * as React from "react";
import { CheckCircle2, FileText, Quote, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface DemoClaim {
  id: string;
  label: string;
  citation: string;
  pageLabel: string;
  confidence: string;
  summary: string;
  plainExplanation: string;
  beforeQuote: string;
  exactQuote: string;
  afterQuote: string;
}

const DEMO_CLAIMS: DemoClaim[] = [
  {
    id: "claim-1",
    label: "Key Point 1",
    citation: "p. 4 · ¶ 2",
    pageLabel: "Page 4 of 18",
    confidence: "High Confidence",
    summary:
      "Competitive inhibitors bind reversibly to the active site, raising apparent Km without altering Vmax.",
    plainExplanation:
      "If you flood the reaction with enough substrate, it outcompetes the inhibitor so top speed stays the same.",
    beforeQuote:
      "In classical Michaelis–Menten kinetics, inhibitor classes differ in active-site access. ",
    exactQuote:
      "A competitive inhibitor binds reversibly to the free enzyme's active site, increasing apparent Km while leaving Vmax unchanged at saturating substrate levels.",
    afterQuote: " On a Lineweaver–Burk plot, lines intersect on the vertical 1/v axis.",
  },
  {
    id: "claim-2",
    label: "Formula",
    citation: "p. 6 · Eq. 3",
    pageLabel: "Page 6 of 18",
    confidence: "High Confidence",
    summary: "Reaction velocity reaches half-maximal rate (½ Vmax) precisely when [S] = Km.",
    plainExplanation:
      "Km is simply the substrate concentration required to run the enzyme at 50% of its maximum speed.",
    beforeQuote: "From the rate law v = (Vmax · [S]) / (Km + [S]), substituting [S] = Km yields ",
    exactQuote:
      "v = Vmax / 2, establishing Km as the substrate concentration at which reaction velocity equals half of Vmax.",
    afterQuote: " Lower Km generally reflects tighter apparent substrate affinity.",
  },
  {
    id: "claim-3",
    label: "Scanned Note",
    citation: "p. 11 · Margin",
    pageLabel: "Page 11 of 18 (Scanned)",
    confidence: "Medium OCR",
    summary:
      "Allosteric enzymes produce sigmoidal velocity curves rather than hyperbolic Michaelis–Menten curves.",
    plainExplanation:
      "Because subunits communicate cooperatively, binding one molecule makes the next one bind more easily.",
    beforeQuote: "[Instructor handwritten margin note, scanned PDF] Unlike single-site enzymes, ",
    exactQuote:
      "multisubunit allosteric enzymes exhibit cooperative binding and sigmoidal v vs. [S] kinetics.",
    afterQuote: " Exam tip: compare hemoglobin oxygen binding curve.",
  },
];

export function HeroPreview() {
  const [selectedId, setSelectedId] = React.useState<string>(DEMO_CLAIMS[0].id);
  const active = DEMO_CLAIMS.find((c) => c.id === selectedId) ?? DEMO_CLAIMS[0];

  return (
    <div
      aria-label="Interactive source verification preview"
      className="border-border bg-card overflow-hidden rounded-2xl border shadow-md"
    >
      {/* Window Header */}
      <div className="border-border bg-muted/60 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div className="text-foreground flex items-center gap-2 text-xs font-medium">
          <FileText className="text-primary size-4" aria-hidden="true" />
          <span className="font-mono">BIO204_Enzyme_Kinetics_Lecture.pdf</span>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="verified">
            <CheckCircle2 aria-hidden="true" />3 / 3 Cited
          </Badge>
          <span className="text-muted-foreground hidden text-xs sm:inline">
            Click a claim to verify source
          </span>
        </div>
      </div>

      {/* Split Pane */}
      <div className="divide-border grid divide-y lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        {/* Left: Original Source Excerpt */}
        <div className="bg-background/70 flex flex-col justify-between gap-4 p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                Original Source
              </span>
              <Badge variant="outline" className="font-mono text-[11px]">
                {active.pageLabel}
              </Badge>
            </div>

            <div className="border-border bg-card rounded-xl border p-4 shadow-2xs">
              <p className="text-muted-foreground font-serif text-[0.9375rem] leading-relaxed">
                {active.beforeQuote}
                <mark className="bg-highlight text-highlight-foreground rounded-xs px-1 py-0.5 font-medium">
                  {active.exactQuote}
                </mark>
                {active.afterQuote}
              </p>
            </div>
          </div>

          <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <Quote className="text-primary size-3.5" aria-hidden="true" />
              Verbatim passage highlighted
            </span>
            <Badge variant={active.confidence === "Medium OCR" ? "warning" : "verified"}>
              {active.confidence}
            </Badge>
          </div>
        </div>

        {/* Right: AI Extracted Claims */}
        <div className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
              <Sparkles className="text-primary size-3.5" aria-hidden="true" />
              AI Study Notes
            </span>
            <span className="text-muted-foreground text-xs">Select to inspect</span>
          </div>

          <div className="space-y-2.5" role="radiogroup" aria-label="Sample extracted claims">
            {DEMO_CLAIMS.map((claim) => {
              const isSelected = claim.id === active.id;
              return (
                <button
                  key={claim.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSelectedId(claim.id)}
                  className={cn(
                    "focus-visible:outline-ring w-full cursor-pointer rounded-xl border p-3.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2",
                    isSelected
                      ? "border-primary bg-primary-subtle/50 shadow-2xs"
                      : "border-border bg-card hover:border-primary/40 hover:bg-muted/40"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-primary text-xs font-semibold">{claim.label}</span>
                    <Badge variant="citation">{claim.citation}</Badge>
                  </div>
                  <p className="text-foreground mt-1.5 text-sm leading-snug font-medium">
                    {claim.summary}
                  </p>
                  {isSelected && (
                    <p className="border-primary/15 text-muted-foreground mt-2 border-t pt-2 text-xs leading-relaxed">
                      <span className="text-foreground font-semibold">In plain English:</span>{" "}
                      {claim.plainExplanation}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
