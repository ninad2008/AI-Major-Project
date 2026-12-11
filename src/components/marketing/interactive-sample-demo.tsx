"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  ListChecks,
  ShieldCheck,
  Sparkles,
  Table2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";
import type { ActiveSourceReference } from "@/components/viewer/types";

const LazyPdfSourceViewer = dynamic(
  () => import("@/components/viewer/pdf-source-viewer").then((m) => m.PdfSourceViewer),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3 p-4">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-[520px] w-full rounded-lg" />
      </div>
    ),
  }
);

const DEMO_KEY_POINTS = [
  {
    id: "kp-1",
    title: "First Law of Thermodynamics",
    detail:
      "Internal energy change of a closed system equals absorbed heat minus mechanical work output: dU = Q - W (isothermal ideal gas: dU = 0 so Q = W).",
    location: "Page 1",
    unitNumber: 1,
    quote: "Formula: dU = Q - W",
    confidence: "High" as const,
  },
  {
    id: "kp-2",
    title: "Kelvin-Planck Statement & Entropy",
    detail:
      "No cyclic heat engine can convert 100% of absorbed heat into work without rejecting waste heat to a cold sink; isolated universe entropy never decreases (dS >= 0).",
    location: "Page 1",
    unitNumber: 1,
    quote: "No cyclic heat engine can convert 100% of absorbed thermal",
    confidence: "High" as const,
  },
  {
    id: "kp-3",
    title: "Carnot Efficiency & Worked Example",
    detail:
      "Maximum reversible efficiency is eta_max = 1 - (T_c / T_h) using Kelvin temperatures. Between 600 K and 300 K, maximum efficiency is 50% (0.50).",
    location: "Page 2",
    unitNumber: 2,
    quote: "eta_max = 1 - (T_c / T_h)",
    confidence: "High" as const,
  },
  {
    id: "kp-4",
    title: "Upcoming Coursework Deadlines",
    detail:
      "Problem Set 4 (Carnot cycles & entropy) is due October 21, 2026 at 17:00 via Gradescope; Midterm Exam 1 (25% of course grade) is October 28, 2026.",
    location: "Page 2",
    unitNumber: 2,
    quote: "Problem Set 4 (Carnot cycles & entropy calculations) is due October 21, 2026",
    confidence: "High" as const,
  },
];

const DEMO_EXTRACTED = [
  {
    id: "ext-1",
    category: "Formula",
    label: "First Law of Thermodynamics",
    value: "dU = Q - W",
    location: "Page 1",
    unitNumber: 1,
    quote: "Formula: dU = Q - W",
  },
  {
    id: "ext-2",
    category: "Formula",
    label: "Carnot Maximum Efficiency",
    value: "eta_max = 1 - (T_c / T_h)  [T in Kelvin]",
    location: "Page 2",
    unitNumber: 2,
    quote: "eta_max = 1 - (T_c / T_h)",
  },
  {
    id: "ext-3",
    category: "Deadline",
    label: "Problem Set 4",
    value: "October 21, 2026 at 17:00 (Gradescope)",
    location: "Page 2",
    unitNumber: 2,
    quote: "due October 21, 2026 at 17:00 via Gradescope",
  },
  {
    id: "ext-4",
    category: "Grading",
    label: "Midterm Exam 1",
    value: "25% of course grade — October 28, 2026 (Lectures 1–7)",
    location: "Page 2",
    unitNumber: 2,
    quote: "counts for 25% of the course grade (Date: October 28, 2026)",
  },
  {
    id: "ext-5",
    category: "Instructor",
    label: "Dr. Elena Vance",
    value: "PHYS 204 Lecturer — Rutherford Hall 110",
    location: "Page 1",
    unitNumber: 1,
    quote: "Instructor: Dr. Elena Vance",
  },
];

const READING_LEVEL_COPY = {
  simple: {
    heading: "Plain-Language First-Year Breakdown",
    overview:
      "Think of a heat engine like a waterwheel: water only spins the wheel when it falls from a high ledge to a lower stream. In the exact same way, a heat engine only produces useful work when thermal energy flows from a hot reservoir to a cooler one—so 100% conversion is physically impossible.",
    analogy:
      "Between a 600 K boiler and a 300 K cooling sink, half of the thermal drop is unavailable, capping even an ideal frictionless engine at 50% efficiency.",
  },
  standard: {
    heading: "Standard University Course Explanation",
    overview:
      "Lecture 7 links the First Law (dU = Q - W) with the Second Law's Kelvin-Planck constraint. Because any cyclic engine must reject heat to a cold sink at absolute temperature T_c, reversible Carnot efficiency eta_max = 1 - T_c/T_h defines a strict thermodynamic upper bound.",
    analogy:
      "Real engines experience friction and irreversible heat transfer across finite gradients, so measured efficiency is always strictly below eta_max.",
  },
  detailed: {
    heading: "Exam-Ready Technical Synthesis",
    overview:
      "For closed systems undergoing quasi-static processes, dU = dQ - dW; along an isothermal ideal-gas leg, dU = 0 hence Q = W. Clausius/Kelvin-Planck equivalence establishes entropy dS = dQ_rev / T as a state function with dS_universe >= 0. Setting zero net entropy generation over a reversible Carnot cycle yields Q_c/Q_h = T_c/T_h and eta_max = 1 - T_c/T_h (0.50 at T_h = 600 K, T_c = 300 K).",
    analogy:
      "Common exam pitfall: always convert Celsius to Kelvin before dividing T_c / T_h, and never claim real cyclic engines can reach or exceed Carnot efficiency.",
  },
};

export function InteractiveSampleDemo() {
  const [activeRef, setActiveRef] = React.useState<ActiveSourceReference | null>(null);
  const [readingLevel, setReadingLevel] = React.useState<"simple" | "standard" | "detailed">(
    "simple"
  );
  const [verifiedIds, setVerifiedIds] = React.useState<Set<string>>(() => new Set(["kp-1"]));
  const [mobilePane, setMobilePane] = React.useState<"insights" | "source">("insights");

  const jumpToSource = (unitNumber: number, location: string, quote: string, label: string) => {
    setActiveRef({
      location,
      region: label,
      quote,
      pageNumber: unitNumber,
    });
    setMobilePane("source");
    toast.info(`Highlighted ${location}`, { description: quote });
  };

  const toggleVerify = (id: string) => {
    setVerifiedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const explanation = READING_LEVEL_COPY[readingLevel];

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      {/* Banner */}
      <div className="border-primary/25 bg-primary-subtle/40 flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="verified">
              <Sparkles className="size-3" aria-hidden="true" />
              Interactive Sample Demo · No Sign-In Required
            </Badge>
            <Badge variant="outline" className="font-mono text-[11px]">
              01-clean-lecture-notes.pdf · 2 pages
            </Badge>
          </div>
          <h1 className="font-serif text-xl font-semibold tracking-tight sm:text-2xl">
            PHYS 204 — Lecture 7: Thermodynamics &amp; Carnot Heat Engines
          </h1>
          <p className="text-muted-foreground text-xs sm:text-sm">
            Click any citation pill on the right to jump straight to the exact highlighted line in
            the PDF viewer on the left.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href="/api/demo/sample" target="_blank" rel="noopener noreferrer">
              <FileText className="mr-1.5 size-3.5" aria-hidden="true" />
              Raw PDF
            </a>
          </Button>
          <Button size="sm" asChild>
            <Link href="/sign-up">
              Upload Your Own Files
              <ArrowRight className="ml-1.5 size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Mobile Pane Switcher */}
      <div className="flex lg:hidden" role="tablist" aria-label="Demo pane view">
        <div className="bg-muted grid w-full grid-cols-2 rounded-lg p-1 text-xs font-medium">
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "insights"}
            onClick={() => setMobilePane("insights")}
            className={cn(
              "rounded-md py-2 transition-colors",
              mobilePane === "insights"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground"
            )}
          >
            AI Study Notes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === "source"}
            onClick={() => setMobilePane("source")}
            className={cn(
              "rounded-md py-2 transition-colors",
              mobilePane === "source"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground"
            )}
          >
            Original PDF Viewer
          </button>
        </div>
      </div>

      {/* Split-Pane Layout */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Real PDF Viewer */}
        <Card
          className={cn(
            "overflow-hidden lg:col-span-6",
            mobilePane === "insights" && "hidden lg:block"
          )}
        >
          <CardHeader className="border-b py-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-sm font-semibold tracking-tight">
                Original Document Source
              </h2>
              {activeRef && (
                <Badge variant="subtle" className="font-mono text-[10.5px]">
                  Spotlight: {activeRef.location}
                </Badge>
              )}
            </div>
          </CardHeader>
          <div className="h-[640px]">
            <LazyPdfSourceViewer
              documentId="demo-sample"
              filename="01-clean-lecture-notes.pdf"
              fileUrlOverride="/api/demo/sample"
              activeReference={activeRef}
            />
          </div>
        </Card>

        {/* Right: Structured AI Study Insights */}
        <div
          className={cn("space-y-4 lg:col-span-6", mobilePane === "source" && "hidden lg:block")}
        >
          <Card className="bg-muted/35">
            <CardContent className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="text-verified size-4" aria-hidden="true" />
                <span>
                  <strong>Verification Progress:</strong> {verifiedIds.size} of{" "}
                  {DEMO_KEY_POINTS.length} key points verified
                </span>
              </div>
              <Badge variant="verified">Readable Quality</Badge>
            </CardContent>
          </Card>

          <Tabs defaultValue="keypoints" className="space-y-4">
            <TabsList className="flex h-auto flex-wrap justify-start gap-1">
              <TabsTrigger value="keypoints" className="gap-1.5 text-xs">
                <ListChecks className="size-3.5" aria-hidden="true" />
                Key Points ({DEMO_KEY_POINTS.length})
              </TabsTrigger>
              <TabsTrigger value="explanation" className="gap-1.5 text-xs">
                <BookOpen className="size-3.5" aria-hidden="true" />
                Reading Levels
              </TabsTrigger>
              <TabsTrigger value="extracted" className="gap-1.5 text-xs">
                <Table2 className="size-3.5" aria-hidden="true" />
                Extracted Info ({DEMO_EXTRACTED.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="keypoints" className="space-y-3">
              {DEMO_KEY_POINTS.map((kp, idx) => {
                const isVerified = verifiedIds.has(kp.id);
                return (
                  <Card key={kp.id}>
                    <CardContent className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-sm font-semibold">
                          {idx + 1}. {kp.title}
                        </h2>
                        <Badge variant="verified" className="shrink-0 text-[10px]">
                          {kp.confidence}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground text-xs leading-relaxed">{kp.detail}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 font-mono text-[11px]"
                          onClick={() =>
                            jumpToSource(kp.unitNumber, kp.location, kp.quote, kp.title)
                          }
                        >
                          Verify on {kp.location} →
                        </Button>
                        <Button
                          type="button"
                          variant={isVerified ? "default" : "ghost"}
                          size="sm"
                          className="h-7 text-xs"
                          aria-pressed={isVerified}
                          onClick={() => toggleVerify(kp.id)}
                        >
                          <CheckCircle2 className="mr-1 size-3.5" aria-hidden="true" />
                          {isVerified ? "Verified" : "Mark Verified"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </TabsContent>

            <TabsContent value="explanation" className="space-y-4">
              <Card>
                <CardHeader className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">{explanation.heading}</CardTitle>
                    <CopyButton
                      text={`${explanation.overview}\n\n${explanation.analogy}`}
                      label="Copy"
                    />
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Choose explanation reading level"
                    className="bg-muted inline-flex rounded-lg p-1 text-xs"
                  >
                    {(["simple", "standard", "detailed"] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        role="radio"
                        aria-checked={readingLevel === lvl}
                        onClick={() => setReadingLevel(lvl)}
                        className={cn(
                          "rounded-md px-3 py-1.5 font-medium capitalize transition-colors",
                          readingLevel === lvl
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-sm leading-relaxed">
                  <p>{explanation.overview}</p>
                  <div className="bg-primary-subtle/50 rounded-lg border p-3 text-xs">
                    <strong className="text-primary">Key Takeaway / Analogy: </strong>
                    {explanation.analogy}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="extracted">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Structured Academic Extraction</CardTitle>
                  <CardDescription className="text-xs">
                    Click any source anchor to verify formulas, deadlines, and grading weights in
                    the PDF.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto border-t">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="bg-muted/50 text-muted-foreground border-b">
                          <th className="px-3 py-2 font-medium">Category</th>
                          <th className="px-3 py-2 font-medium">Item</th>
                          <th className="px-3 py-2 font-medium">Extracted Value</th>
                          <th className="px-3 py-2 font-medium">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {DEMO_EXTRACTED.map((row) => (
                          <tr key={row.id} className="hover:bg-muted/20">
                            <td className="px-3 py-2.5">
                              <Badge variant="outline" className="text-[10px]">
                                {row.category}
                              </Badge>
                            </td>
                            <td className="px-3 py-2.5 font-medium">{row.label}</td>
                            <td className="px-3 py-2.5 font-mono text-[11px]">{row.value}</td>
                            <td className="px-3 py-2.5">
                              <button
                                type="button"
                                onClick={() =>
                                  jumpToSource(row.unitNumber, row.location, row.quote, row.label)
                                }
                                className="text-primary font-mono text-[11px] font-medium hover:underline"
                              >
                                {row.location}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
