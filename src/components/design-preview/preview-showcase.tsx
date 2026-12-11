"use client";

import * as React from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Flag,
  FileSearch,
  Sparkles,
  BookOpen,
  Quote,
  Layers,
  Bell,
  Upload,
  Check,
  Eye,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton, DocumentCardSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { ErrorState } from "@/components/layout/error-state";
import { ThemeToggle } from "@/components/layout/theme-toggle";

const COLOR_SWATCHES = [
  {
    name: "Academic Teal (Primary)",
    token: "--primary",
    lightHex: "#1B5E63",
    darkHex: "#52AFB5",
    className: "bg-primary text-primary-foreground",
    usage: "Primary CTAs, active tabs, citation accents",
  },
  {
    name: "Teal Tint (Subtle)",
    token: "--primary-subtle",
    lightHex: "#E7F2F2",
    darkHex: "#152B2E",
    className: "bg-primary-subtle text-primary-subtle-foreground border border-primary/20",
    usage: "Active nav pills, citation chips, callouts",
  },
  {
    name: "Archival Paper (Background)",
    token: "--background",
    lightHex: "#FAF9F6",
    darkHex: "#111415",
    className: "bg-background text-foreground border border-border",
    usage: "Main canvas, reduced glare for reading",
  },
  {
    name: "Surface Card",
    token: "--card",
    lightHex: "#FFFFFF",
    darkHex: "#171B1D",
    className: "bg-card text-card-foreground border border-border",
    usage: "Document cards, panels, dialogs",
  },
  {
    name: "Warm Stone (Muted)",
    token: "--muted",
    lightHex: "#F3F0EA",
    darkHex: "#1E2326",
    className: "bg-muted text-muted-foreground border border-border",
    usage: "Tab lists, secondary containers, skeletons",
  },
  {
    name: "Verified Sage",
    token: "--verified",
    lightHex: "#1B6B46",
    darkHex: "#58C28D",
    className: "bg-verified text-verified-foreground",
    usage: "User-verified facts, healthy status",
  },
  {
    name: "OCR Caution Ochre",
    token: "--warning",
    lightHex: "#9A5B06",
    darkHex: "#EAB354",
    className: "bg-warning text-warning-foreground",
    usage: "Blurry scans, medium/low OCR confidence",
  },
  {
    name: "Flagged Crimson",
    token: "--destructive",
    lightHex: "#B4232A",
    darkHex: "#F0757B",
    className: "bg-destructive text-destructive-foreground",
    usage: "Flagged discrepancies, delete actions, errors",
  },
];

export function PreviewShowcase() {
  const [isButtonLoading, setIsButtonLoading] = React.useState(false);
  const [showSkeletonPreview, setShowSkeletonPreview] = React.useState(true);
  const [factStatus, setFactStatus] = React.useState<"unreviewed" | "verified" | "flagged">(
    "unreviewed"
  );
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const simulateLoading = () => {
    setIsButtonLoading(true);
    window.setTimeout(() => {
      setIsButtonLoading(false);
      toast.success("Extraction preview complete", {
        description: "Simulated loading state finished cleanly.",
      });
    }, 1200);
  };

  return (
    <div className="space-y-12 pb-8">
      {/* Header */}
      <header className="border-border flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="subtle">Design System v1</Badge>
            <Badge variant="verified">WCAG AA Contrast</Badge>
          </div>
          <h1 className="type-display">StudyLens Design Preview</h1>
          <p className="type-body text-muted-foreground max-w-2xl">
            A calm, scholarly visual language pairing warm archival paper surfaces, deep academic
            teal, editorial serif headings, and clear verification semantics.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground text-xs">Toggle theme:</span>
          <ThemeToggle />
        </div>
      </header>

      {/* 1. Color Palette */}
      <section aria-labelledby="palette-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="palette-heading" className="type-h2">
            1. Color Palette &amp; Semantic Tokens
          </h2>
          <p className="type-meta">
            Switch between Light and Dark mode above to verify contrast ratios across both palettes.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COLOR_SWATCHES.map((swatch) => (
            <div
              key={swatch.token}
              className="border-border bg-card overflow-hidden rounded-xl border shadow-2xs"
            >
              <div className={`flex h-20 items-end justify-between p-3 ${swatch.className}`}>
                <span className="font-mono text-xs font-medium">{swatch.token}</span>
                <span className="rounded bg-black/15 px-1.5 py-0.5 font-mono text-[11px] backdrop-blur-xs">
                  Aa
                </span>
              </div>
              <div className="space-y-1 p-3.5">
                <p className="text-foreground text-sm font-semibold">{swatch.name}</p>
                <p className="text-muted-foreground font-mono text-[11px]">
                  Light {swatch.lightHex} · Dark {swatch.darkHex}
                </p>
                <p className="text-muted-foreground text-xs leading-relaxed">{swatch.usage}</p>
              </div>
            </div>
          ))}
        </div>

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="space-y-1">
              <p className="text-sm font-medium">Source Highlighter Token (`--highlight`)</p>
              <p className="type-body text-muted-foreground">
                Used to spotlight verbatim source passages:{" "}
                <mark className="bg-highlight text-highlight-foreground rounded-xs px-1.5 py-0.5">
                  &ldquo;ATP synthase uses the proton-motive force across the inner mitochondrial
                  membrane.&rdquo;
                </mark>
              </p>
            </div>
            <Badge variant="citation">p. 14 · High Confidence</Badge>
          </CardContent>
        </Card>
      </section>

      {/* 2. Typography Scale */}
      <section aria-labelledby="typography-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="typography-heading" className="type-h2">
            2. Typography Scale
          </h2>
          <p className="type-meta">
            Source Serif 4 for calm editorial headings, Inter for dense study interfaces, and
            JetBrains Mono for citations, page references, and formulas.
          </p>
        </div>

        <Card>
          <CardContent className="divide-border/70 divide-y py-2">
            <div className="grid gap-2 py-4 sm:grid-cols-[160px_1fr] sm:items-baseline">
              <span className="text-muted-foreground font-mono text-xs">Display · 36px Serif</span>
              <p className="type-display">Cellular Respiration &amp; Bioenergetics</p>
            </div>
            <div className="grid gap-2 py-4 sm:grid-cols-[160px_1fr] sm:items-baseline">
              <span className="text-muted-foreground font-mono text-xs">H1 · 30px Serif</span>
              <p className="type-h1">Oxidative Phosphorylation Overview</p>
            </div>
            <div className="grid gap-2 py-4 sm:grid-cols-[160px_1fr] sm:items-baseline">
              <span className="text-muted-foreground font-mono text-xs">H2 · 22px Serif</span>
              <p className="type-h2">Key Verified Claims from Lecture 06</p>
            </div>
            <div className="grid gap-2 py-4 sm:grid-cols-[160px_1fr] sm:items-baseline">
              <span className="text-muted-foreground font-mono text-xs">H3 · 18px Sans</span>
              <p className="type-h3">Chemiosmotic Coupling Mechanism</p>
            </div>
            <div className="grid gap-2 py-4 sm:grid-cols-[160px_1fr] sm:items-baseline">
              <span className="text-muted-foreground font-mono text-xs">Body · 15px Sans</span>
              <p className="type-body max-w-2xl">
                Electrons donated by NADH and FADH2 travel through Complexes I–IV, pumping protons
                into the intermembrane space. The resulting electrochemical gradient drives ATP
                synthesis as protons flow back into the matrix.
              </p>
            </div>
            <div className="grid gap-2 py-4 sm:grid-cols-[160px_1fr] sm:items-baseline">
              <span className="text-muted-foreground font-mono text-xs">Meta · 13px Sans</span>
              <p className="type-meta">
                Uploaded 4 minutes ago · 18 pages · 14 of 16 extracted facts verified against source
              </p>
            </div>
            <div className="grid gap-2 py-4 sm:grid-cols-[160px_1fr] sm:items-baseline">
              <span className="text-muted-foreground font-mono text-xs">Citation · 12px Mono</span>
              <p className="type-citation text-primary">
                [Slide 11 · quote match 98%] ΔG°&apos; = −30.5 kJ/mol
              </p>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 3. Buttons */}
      <section aria-labelledby="buttons-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="buttons-heading" className="type-h2">
            3. Buttons
          </h2>
          <p className="type-meta">
            All variants support keyboard focus rings, disabled states, icons, and async loading.
          </p>
        </div>

        <Card>
          <CardContent className="space-y-6">
            <div className="space-y-2.5">
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Variants
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button onClick={() => toast.info("Primary action triggered")}>
                  <Upload className="size-4" aria-hidden="true" />
                  Primary
                </Button>
                <Button variant="subtle" onClick={() => toast.info("Subtle action triggered")}>
                  <Sparkles className="size-4" aria-hidden="true" />
                  Subtle Teal
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => toast.info("Secondary action triggered")}
                >
                  Secondary
                </Button>
                <Button variant="outline" onClick={() => toast.info("Outline action triggered")}>
                  Outline
                </Button>
                <Button variant="ghost" onClick={() => toast.info("Ghost action triggered")}>
                  Ghost
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => toast.error("Destructive confirmation preview")}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  Destructive
                </Button>
                <Button variant="link" onClick={() => toast.info("Link button activated")}>
                  Text Link
                </Button>
              </div>
            </div>

            <div className="border-border/70 space-y-2.5 border-t pt-5">
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Sizes &amp; Interactive States
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button size="sm" variant="outline" onClick={() => toast.info("Small button")}>
                  Small
                </Button>
                <Button size="default" variant="outline" onClick={() => toast.info("Default size")}>
                  Default
                </Button>
                <Button size="lg" variant="outline" onClick={() => toast.info("Large button")}>
                  Large
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Preview icon button"
                  onClick={() => toast.info("Icon button activated")}
                >
                  <Eye className="size-4" aria-hidden="true" />
                </Button>
                <Button isLoading={isButtonLoading} onClick={simulateLoading}>
                  {isButtonLoading ? "Analyzing…" : "Test Loading State"}
                </Button>
                <Button disabled variant="secondary">
                  Disabled
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 4. Badges */}
      <section aria-labelledby="badges-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="badges-heading" className="type-h2">
            4. Badges &amp; Verification Pills
          </h2>
          <p className="type-meta">
            Semantic status is always communicated with both icon + text, never color alone.
          </p>
        </div>

        <Card>
          <CardContent className="flex flex-wrap items-center gap-2.5">
            <Badge>PDF Document</Badge>
            <Badge variant="subtle">Exam-Ready Mode</Badge>
            <Badge variant="secondary">Biology 201</Badge>
            <Badge variant="outline">12 Slides</Badge>
            <Badge variant="verified">
              <CheckCircle2 aria-hidden="true" />
              Verified Against Source
            </Badge>
            <Badge variant="warning">
              <AlertTriangle aria-hidden="true" />
              Low Scan Confidence
            </Badge>
            <Badge variant="destructive">
              <Flag aria-hidden="true" />
              Flagged for Review
            </Badge>
            <Badge variant="citation">
              <Quote aria-hidden="true" />
              p. 7 · ¶ 3
            </Badge>
          </CardContent>
        </Card>
      </section>

      {/* 5. Cards (including interactive source-verified card) */}
      <section aria-labelledby="cards-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="cards-heading" className="type-h2">
            5. Cards
          </h2>
          <p className="type-meta">
            Interactive academic fact card showing how students audit extracted facts against the
            source.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle>Interactive Fact Verification Card</CardTitle>
                {factStatus === "verified" && (
                  <Badge variant="verified">
                    <CheckCircle2 aria-hidden="true" />
                    Verified
                  </Badge>
                )}
                {factStatus === "flagged" && (
                  <Badge variant="destructive">
                    <Flag aria-hidden="true" />
                    Flagged
                  </Badge>
                )}
                {factStatus === "unreviewed" && <Badge variant="secondary">Unreviewed</Badge>}
              </div>
              <CardDescription>
                Extracted from{" "}
                <span className="font-mono text-xs">Lecture_04_Thermodynamics.pdf</span>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="type-body">
                A reaction is spontaneous at constant temperature and pressure only when the Gibbs
                free energy change is negative (ΔG &lt; 0).
              </p>
              <div className="border-border/80 bg-muted/60 text-muted-foreground rounded-lg border p-3 text-xs leading-relaxed">
                <span className="text-foreground font-medium">Source quote:</span> &ldquo;At
                constant T and P, any process proceeds spontaneously in the direction of decreasing
                Gibbs energy (ΔG &lt; 0).&rdquo;
              </div>
            </CardContent>
            <CardFooter>
              <Badge variant="citation">Page 4 · High Confidence</Badge>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant={factStatus === "verified" ? "default" : "outline"}
                  onClick={() => {
                    setFactStatus("verified");
                    toast.success("Fact marked as verified");
                  }}
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  Verify
                </Button>
                <Button
                  size="sm"
                  variant={factStatus === "flagged" ? "destructive" : "ghost"}
                  onClick={() => {
                    setFactStatus("flagged");
                    toast.warning("Fact flagged for closer review");
                  }}
                >
                  <Flag className="size-3.5" aria-hidden="true" />
                  Flag
                </Button>
              </div>
            </CardFooter>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle>Document Summary Card</CardTitle>
                <Badge variant="subtle">PPTX · 24 Slides</Badge>
              </div>
              <CardDescription>Course: Macroeconomics 102 · Analyzed with Gemini</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="type-body text-muted-foreground">
                Covers central bank open-market operations, the Taylor rule, and short-run
                inflation–unemployment trade-offs along the Phillips curve.
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="outline">Monetary Policy</Badge>
                <Badge variant="outline">Phillips Curve</Badge>
                <Badge variant="outline">Interest Rates</Badge>
              </div>
            </CardContent>
            <CardFooter>
              <span className="type-meta">18 / 20 facts verified</span>
              <Badge variant="verified">90% Audited</Badge>
            </CardFooter>
          </Card>
        </div>
      </section>

      {/* 6. Tabs */}
      <section aria-labelledby="tabs-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="tabs-heading" className="type-h2">
            6. Tabs (Study Workspace Pattern)
          </h2>
          <p className="type-meta">
            Full arrow-key navigation built on Radix Tabs for switching between AI study views.
          </p>
        </div>

        <Card>
          <CardContent className="pt-6">
            <Tabs defaultValue="summary">
              <TabsList aria-label="Study insights views">
                <TabsTrigger value="summary">Summary</TabsTrigger>
                <TabsTrigger value="simplified">Simplified Explanation</TabsTrigger>
                <TabsTrigger value="key-points">Key Points</TabsTrigger>
                <TabsTrigger value="structured">Structured Data</TabsTrigger>
              </TabsList>

              <TabsContent
                value="summary"
                className="border-border bg-muted/35 rounded-lg border p-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="type-h3">Executive Summary</h3>
                    <Badge variant="citation">Pages 1–3</Badge>
                  </div>
                  <p className="type-body text-muted-foreground">
                    Enzyme kinetics describes how reaction velocity depends on substrate
                    concentration. Under Michaelis–Menten assumptions, velocity rises hyperbolically
                    toward a maximum rate (Vmax) as active sites saturate.
                  </p>
                </div>
              </TabsContent>

              <TabsContent
                value="simplified"
                className="border-border bg-muted/35 rounded-lg border p-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="type-h3">Plain-Language Analogy</h3>
                    <Badge variant="subtle">Simple Mode</Badge>
                  </div>
                  <p className="type-body text-muted-foreground">
                    Think of enzymes as checkout cashiers and substrates as shoppers. Adding more
                    shoppers speeds up total checkouts until every register is busy—after that point
                    (Vmax), a longer line cannot make checkouts any faster.
                  </p>
                </div>
              </TabsContent>

              <TabsContent
                value="key-points"
                className="border-border bg-muted/35 rounded-lg border p-5"
              >
                <ul className="space-y-2.5 text-sm">
                  <li className="flex items-start justify-between gap-3">
                    <span>
                      <strong>Km</strong> equals the substrate concentration at half-maximal
                      velocity (½ Vmax).
                    </span>
                    <Badge variant="citation">p. 2</Badge>
                  </li>
                  <li className="flex items-start justify-between gap-3">
                    <span>
                      Competitive inhibitors raise apparent <strong>Km</strong> without changing{" "}
                      <strong>Vmax</strong>.
                    </span>
                    <Badge variant="citation">p. 3</Badge>
                  </li>
                </ul>
              </TabsContent>

              <TabsContent
                value="structured"
                className="border-border bg-muted/35 overflow-x-auto rounded-lg border p-5"
              >
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-border text-muted-foreground border-b text-xs uppercase">
                      <th className="py-2 pr-4 font-medium">Inhibitor Type</th>
                      <th className="py-2 pr-4 font-medium">Effect on Km</th>
                      <th className="py-2 pr-4 font-medium">Effect on Vmax</th>
                      <th className="py-2 font-medium">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border/60 divide-y">
                    <tr>
                      <td className="py-2.5 pr-4 font-medium">Competitive</td>
                      <td className="py-2.5 pr-4">Increases</td>
                      <td className="py-2.5 pr-4">Unchanged</td>
                      <td className="py-2.5">
                        <Badge variant="citation">p. 3</Badge>
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-medium">Noncompetitive</td>
                      <td className="py-2.5 pr-4">Unchanged</td>
                      <td className="py-2.5 pr-4">Decreases</td>
                      <td className="py-2.5">
                        <Badge variant="citation">p. 4</Badge>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </section>

      {/* 7. Dialog & Toast */}
      <section aria-labelledby="overlays-heading" className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle id="overlays-heading">7. Accessible Dialog</CardTitle>
            <CardDescription>
              Focus-trapped modal built with Radix Dialog, Escape dismissal, and clear ARIA labels.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="subtle">
                  <FileSearch className="size-4" aria-hidden="true" />
                  Open Citation Audit Dialog
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Verify Extracted Citation</DialogTitle>
                  <DialogDescription>
                    Compare the extracted quote against Page 7 of your uploaded PDF before marking
                    it verified.
                  </DialogDescription>
                </DialogHeader>
                <div className="border-border bg-muted/50 space-y-3 rounded-lg border p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Verbatim Source Quote</span>
                    <Badge variant="citation">p. 7 · High Confidence</Badge>
                  </div>
                  <p className="text-muted-foreground leading-relaxed">
                    &ldquo;Standard reduction potential (E°&apos;) measures the tendency of a redox
                    couple to acquire electrons under standard biochemical conditions.&rdquo;
                  </p>
                </div>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline">Cancel</Button>
                  </DialogClose>
                  <Button
                    onClick={() => {
                      setDialogOpen(false);
                      toast.success("Citation verified", {
                        description: "Marked as verified against Page 7.",
                      });
                    }}
                  >
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    Confirm Verification
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>8. Toast Notifications (Sonner)</CardTitle>
            <CardDescription>
              Non-intrusive, theme-aware announcements for upload, analysis, and verification
              events.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                toast.success("Document analyzed", {
                  description: "Extracted 14 key points and 2 tables with source citations.",
                })
              }
            >
              <Bell className="size-3.5" aria-hidden="true" />
              Success Toast
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                toast.warning("Low scan legibility detected", {
                  description: "Page 3 appears skewed. Review highlighted OCR citations.",
                })
              }
            >
              Warning Toast
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                toast.error("Upload rejected", {
                  description: "Unsupported file format. Upload PDF, DOCX, PPTX, or an image.",
                })
              }
            >
              Error Toast
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                toast("Exported study notes", {
                  description: "biochem-ch4.md downloaded.",
                  action: {
                    label: "Undo",
                    onClick: () => toast.info("Action callback triggered"),
                  },
                })
              }
            >
              With Action
            </Button>
          </CardContent>
        </Card>
      </section>

      {/* 9. Skeletons */}
      <section aria-labelledby="skeletons-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 id="skeletons-heading" className="type-h2">
              9. Loading Skeletons
            </h2>
            <p className="type-meta">
              Toggle between loading skeletons and loaded UI to preview layout stability.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowSkeletonPreview((prev) => !prev)}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            {showSkeletonPreview ? "Show Loaded State" : "Show Skeleton State"}
          </Button>
        </div>

        {showSkeletonPreview ? (
          <div className="grid gap-4 md:grid-cols-2">
            <DocumentCardSkeleton />
            <Card>
              <CardHeader>
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-3.5 w-64" />
              </CardHeader>
              <CardContent className="space-y-2.5">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-3/4" />
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Organic_Chemistry_Ch5.pdf</CardTitle>
                  <Badge variant="verified">Ready</Badge>
                </div>
                <CardDescription>22 pages · Stereochemistry &amp; Chirality</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="type-body text-muted-foreground">
                  Includes R/S configuration rules, enantiomer vs. diastereomer comparisons, and
                  verified practice definitions.
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Analysis Complete</CardTitle>
                <CardDescription>
                  Zero layout shift when skeletons transition to data.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="type-body text-muted-foreground">
                  Every panel uses matched placeholder heights so reading position stays stable.
                </p>
              </CardContent>
            </Card>
          </div>
        )}
      </section>

      {/* 10. Empty & Error States */}
      <section aria-labelledby="states-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="states-heading" className="type-h2">
            10. Empty &amp; Error States
          </h2>
          <p className="type-meta">
            Reusable accessible states used across the library, search results, and extraction
            panels.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <EmptyState
            icon={<BookOpen className="size-6" />}
            title="No documents in this course yet"
            description="Upload lecture slides, textbook chapters, or scanned whiteboard photos to generate verified study notes."
            action={
              <Button
                size="sm"
                onClick={() =>
                  toast.info("Upload flow is scheduled in Phase 2", {
                    description: "This empty state action is wired and accessible.",
                  })
                }
              >
                <Upload className="size-3.5" aria-hidden="true" />
                Upload First Document
              </Button>
            }
            secondaryAction={
              <Button
                size="sm"
                variant="outline"
                onClick={() => toast.info("Collections management arrives in Phase 2")}
              >
                <Layers className="size-3.5" aria-hidden="true" />
                Browse Collections
              </Button>
            }
          />

          <div className="flex flex-col justify-between gap-4">
            <EmptyState
              compact
              icon={<FileSearch className="size-5" />}
              title="No matching citations"
              description="Try clearing the low-confidence filter or searching a different keyword."
            />
            <ErrorState
              title="AI extraction timed out"
              description="The Gemini request took longer than expected on this high-resolution scan. Your uploaded file is saved safely."
              onRetry={() =>
                toast.info("Retry triggered", {
                  description: "In production this re-invokes POST /api/documents/[id]/analyze.",
                })
              }
              retryLabel="Retry Analysis"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
