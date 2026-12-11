import Link from "next/link";
import {
  ArrowRight,
  Upload,
  Sparkles,
  CheckCircle2,
  FileText,
  FileSpreadsheet,
  Presentation,
  ImageIcon,
  ShieldCheck,
  SlidersHorizontal,
  ScanEye,
  Table2,
  FlaskConical,
  Download,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { HeroPreview } from "@/components/marketing/hero-preview";
import { FaqAccordion, type FaqItem } from "@/components/marketing/faq-accordion";

const STEPS = [
  {
    number: "01",
    title: "Upload your course materials",
    description:
      "Drop in research PDFs, Word syllabi, lecture slide decks, or phone photos of whiteboards and textbook pages—even angled or low-contrast scans.",
    icon: Upload,
  },
  {
    number: "02",
    title: "Extract clear explanations & structured data",
    description:
      "Server-side multimodal Gemini models analyze both text and visuals to build executive summaries, plain-language breakdowns, key points, formulas, and tables.",
    icon: Sparkles,
  },
  {
    number: "03",
    title: "Verify every fact against the source",
    description:
      "Click any citation pill to jump straight to the highlighted page, slide, paragraph, or image region—confirming accuracy before you memorize or cite it.",
    icon: CheckCircle2,
  },
];

const FORMATS = [
  {
    icon: FileText,
    extension: ".PDF",
    title: "Papers, Textbooks & Scans",
    description:
      "Handles both digital academic PDFs and scanned handouts with page-anchored quotes and low-legibility warnings.",
    highlights: ["Multi-page text & vision", "Page-level citation jumps"],
  },
  {
    icon: FileSpreadsheet,
    extension: ".DOCX",
    title: "Word Docs & Lab Reports",
    description:
      "Preserves headings, sections, and paragraphs so every extracted claim links directly to its exact paragraph anchor.",
    highlights: ["Deterministic paragraph IDs", "Clean structured reader"],
  },
  {
    icon: Presentation,
    extension: ".PPTX",
    title: "Lecture Slide Decks",
    description:
      "Extracts slide titles, bullet hierarchies, embedded tables, and professor speaker notes into concise exam-ready notes.",
    highlights: ["Slide-by-slide indexing", "Speaker notes included"],
  },
  {
    icon: ImageIcon,
    extension: "PNG / JPG / WEBP",
    title: "Photos & Handwritten Notes",
    description:
      "Reads diagrams, equations, and dim whiteboard snapshots with bounding-box overlays and contrast tools.",
    highlights: ["Region highlight boxes", "OCR confidence scoring"],
  },
];

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Source-Grounded Verification",
    description:
      "Every summary claim, key point, and table row includes a verbatim quote and location anchor—plus one-click Verify or Flag controls to track what you have audited.",
  },
  {
    icon: SlidersHorizontal,
    title: "Adaptive Explanation Levels",
    description:
      "Switch seamlessly between Simple (plain-English analogies), Standard (course-level rigor), and Exam-Ready (dense definitions, edge cases, and formulas).",
  },
  {
    icon: ScanEye,
    title: "Low-Quality Scan Resilience",
    description:
      "Multimodal vision reads skewed handouts, equations, and handwritten margin notes while transparently flagging low-confidence regions for manual review.",
  },
  {
    icon: Table2,
    title: "Structured Academic Data",
    description:
      "Automatically pulls comparison tables, glossary terms, mathematical formulas, timelines, and key statistics out of unstructured prose.",
  },
  {
    icon: FlaskConical,
    title: "Prompt Lab, Test Cases & Workflows",
    description:
      "Tune extraction templates in Prompt Lab, validate citation fidelity with Test Cases, and chain repeatable course study steps with Workflows and Automation.",
  },
  {
    icon: Download,
    title: "Clean Exports & Server Privacy",
    description:
      "Export verified study guides to Markdown, JSON, or CSV. All Gemini API calls run exclusively on the server so API keys never reach the browser.",
  },
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "hallucinations",
    question: "How does StudyLens prevent AI hallucinations when I'm studying for exams?",
    answer:
      "Every generated summary point, simplified explanation, definition, and table row is required to carry a verbatim source quote and location anchor (page, slide, paragraph, or image bounding box). Clicking a citation highlights the exact passage in your original document so you can verify or flag every claim yourself.",
  },
  {
    id: "scanned-docs",
    question: "Does it work on blurry textbook photos, scanned PDFs, and handwritten notes?",
    answer:
      "Yes. Instead of relying solely on text extraction, StudyLens sends PDFs and images to multimodal Gemini vision models on the server. When a scan is dim, skewed, or partially illegible, StudyLens surfaces a confidence badge (High, Medium, or Low) so you know exactly which passages deserve a closer look.",
  },
  {
    id: "formats",
    question: "Which file formats can I upload?",
    answer:
      "StudyLens supports PDFs (.pdf), Microsoft Word documents (.docx), PowerPoint decks (.pptx), and common image formats (PNG, JPG/JPEG, WebP). Each format is parsed into addressable source units so citations jump to the right page, paragraph, slide, or visual region.",
  },
  {
    id: "privacy",
    question: "Where are my documents and API keys stored?",
    answer:
      "Your uploaded files and extracted study records are stored locally in your StudyLens SQLite database and server storage folder. The Gemini API key lives strictly in server-side .env variables and is never bundled or transmitted to the browser.",
  },
  {
    id: "prompt-lab",
    question: "What are Prompt Lab, Test Cases, Workflow, and Automation used for?",
    answer:
      "Beyond quick single-document summaries, StudyLens gives power users and research students tools to refine custom extraction instructions (Prompt Lab), benchmark citation accuracy across tricky scans (Test Cases), build repeatable study pipelines (Workflow), and automate course organization and exports (Automation).",
  },
  {
    id: "exports",
    question: "Can I export my verified notes into Notion, Anki, or spreadsheets?",
    answer:
      "Yes. Extracted study notes and verified citations export cleanly as Markdown (for Notion or Obsidian), structured JSON, or CSV (for extracted tables and flashcards), with an option to include only facts you have verified.",
  },
];

export default function MarketingLandingPage() {
  return (
    <div>
      {/* Hero Section */}
      <section className="border-border/70 from-primary-subtle/35 via-background to-background relative border-b bg-gradient-to-b">
        <div className="mx-auto max-w-6xl px-4 pt-14 pb-16 sm:px-6 sm:pt-20 sm:pb-24 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
              <Badge variant="subtle">
                <Sparkles className="size-3" aria-hidden="true" />
                Multimodal AI Academic Assistant
              </Badge>
              <Badge variant="outline">PDF · DOCX · PPTX · Scanned Images</Badge>
            </div>

            <h1 className="text-foreground font-serif text-4xl leading-[1.12] font-semibold tracking-tight sm:text-5xl lg:text-[3.25rem]">
              Turn dense course materials into clear,{" "}
              <span className="text-primary">source-verified</span> study notes.
            </h1>

            <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-base leading-relaxed sm:text-lg">
              Upload research papers, lecture slides, Word handouts, or scanned whiteboard photos.
              StudyLens generates simplified explanations, structured data, and concise key
              points—with every single fact linked back to the original page.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild>
                <Link href="/demo">
                  <Sparkles className="size-4" aria-hidden="true" />
                  Try it now (Sample PDF)
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/dashboard">
                  Open Study Workspace
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button size="lg" variant="ghost" asChild>
                <Link href="/sign-up">
                  <Upload className="size-4" aria-hidden="true" />
                  Create Free Account
                </Link>
              </Button>
            </div>

            <div className="text-muted-foreground mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="text-verified size-3.5" aria-hidden="true" />
                Click any claim to highlight source
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="text-verified size-3.5" aria-hidden="true" />
                Reads low-quality scans &amp; equations
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="text-verified size-3.5" aria-hidden="true" />
                Server-side Gemini API · WCAG AA
              </span>
            </div>
          </div>

          {/* Interactive Split-Pane Preview */}
          <div className="mt-12 sm:mt-16">
            <HeroPreview />
          </div>
        </div>
      </section>

      {/* How It Works in 3 Steps */}
      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="border-border/70 scroll-mt-20 border-b py-16 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <Badge variant="secondary" className="mb-3">
              How It Works
            </Badge>
            <h2 id="how-it-works-heading" className="type-h1">
              From messy lecture files to verified mastery in three steps
            </h2>
            <p className="type-body text-muted-foreground mt-3">
              Designed around how students actually prepare for seminars, problem sets, and final
              exams.
            </p>
          </div>

          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <li key={step.number}>
                  <Card className="h-full">
                    <CardHeader>
                      <div className="mb-3 flex items-center justify-between">
                        <div
                          aria-hidden="true"
                          className="bg-primary-subtle text-primary-subtle-foreground flex size-10 items-center justify-center rounded-lg"
                        >
                          <Icon className="size-5" />
                        </div>
                        <span className="text-muted-foreground font-mono text-xs font-semibold">
                          STEP {step.number}
                        </span>
                      </div>
                      <CardTitle>{step.title}</CardTitle>
                      <CardDescription>{step.description}</CardDescription>
                    </CardHeader>
                  </Card>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Supported Formats */}
      <section
        id="formats"
        aria-labelledby="formats-heading"
        className="border-border/70 bg-muted/35 scroll-mt-20 border-b py-16 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl space-y-2">
              <Badge variant="subtle">Supported Formats</Badge>
              <h2 id="formats-heading" className="type-h1">
                Built for every file your syllabus throws at you
              </h2>
              <p className="type-body text-muted-foreground">
                Each format gets a dedicated parser and source viewer so citations stay accurate—no
                matter how your professor shared the material.
              </p>
            </div>
            <Button variant="outline" asChild className="self-start sm:self-auto">
              <Link href="/documents/new">
                Try Uploading a File
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {FORMATS.map((format) => {
              const Icon = format.icon;
              return (
                <Card key={format.extension} className="flex h-full flex-col">
                  <CardHeader>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div
                        aria-hidden="true"
                        className="border-border bg-muted text-primary flex size-10 items-center justify-center rounded-lg border"
                      >
                        <Icon className="size-5" />
                      </div>
                      <Badge variant="citation">{format.extension}</Badge>
                    </div>
                    <CardTitle className="text-base">{format.title}</CardTitle>
                    <CardDescription>{format.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="mt-auto pt-0">
                    <ul className="border-border/70 text-muted-foreground space-y-1.5 border-t pt-3 text-xs">
                      {format.highlights.map((bullet) => (
                        <li key={bullet} className="flex items-center gap-1.5">
                          <CheckCircle2
                            className="text-verified size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section
        id="features"
        aria-labelledby="features-heading"
        className="border-border/70 scroll-mt-20 border-b py-16 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <Badge variant="secondary" className="mb-3">
              Capabilities
            </Badge>
            <h2 id="features-heading" className="type-h1">
              Academic rigor, without the friction
            </h2>
            <p className="type-body text-muted-foreground mt-3">
              Every feature is engineered to preserve truth, highlight uncertainty, and help you
              retain concepts faster.
            </p>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <Card key={feature.title} className="h-full">
                  <CardHeader>
                    <div
                      aria-hidden="true"
                      className="bg-primary-subtle text-primary-subtle-foreground mb-3 flex size-10 items-center justify-center rounded-lg"
                    >
                      <Icon className="size-5" />
                    </div>
                    <CardTitle className="text-base">{feature.title}</CardTitle>
                    <CardDescription>{feature.description}</CardDescription>
                  </CardHeader>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="border-border/70 bg-muted/35 scroll-mt-20 border-b py-16 sm:py-24"
      >
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 text-center">
            <Badge variant="subtle" className="mb-3">
              FAQ
            </Badge>
            <h2 id="faq-heading" className="type-h1">
              Frequently asked questions
            </h2>
            <p className="type-body text-muted-foreground mt-3">
              Clear answers about source citations, low-quality scans, privacy, and study exports.
            </p>
          </div>

          <FaqAccordion items={FAQ_ITEMS} />
        </div>
      </section>

      {/* Bottom CTA */}
      <section aria-labelledby="cta-heading" className="py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="border-primary/20 bg-primary-subtle/50 rounded-2xl border px-6 py-12 text-center sm:px-12">
            <h2 id="cta-heading" className="type-h1 text-foreground">
              Ready to study with verifiable notes?
            </h2>
            <p className="type-body text-muted-foreground mx-auto mt-3 max-w-xl">
              Jump into your StudyLens workspace to organize readings, inspect prompts, and prepare
              source-backed study guides.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild>
                <Link href="/demo">
                  <Sparkles className="size-4" aria-hidden="true" />
                  Try Sample PDF Now
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/dashboard">
                  Enter Workspace
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
