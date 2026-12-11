export interface DemoDocumentSummary {
  id: string;
  slug: string;
  title: string;
  filename: string;
  type: "PDF" | "DOCX" | "PPTX" | "IMAGE";
  qualityRating: "READABLE" | "PARTIALLY_READABLE" | "POOR" | null;
  status: string;
  routePath: string | null;
  courseName: string | null;
}

export interface DemoWorkspaceStatus {
  active: boolean;
  loadedCount: number;
  totalSamples: number;
  primaryDocumentId: string | null;
  scannedDocumentId: string | null;
  blurryDocumentId: string | null;
  slidesDocumentId: string | null;
  docxDocumentId: string | null;
  documents: DemoDocumentSummary[];
  stats: {
    promptLabRuns: number;
    testCaseRuns: number;
    automationRuns: number;
    verifiedCitations: number;
    totalCitations: number;
  };
}

export type GuidedDemoStepId =
  "upload" | "results" | "verify" | "prompt-lab" | "test-cases" | "automation" | "workflow";

export interface GuidedDemoStep {
  id: GuidedDemoStepId;
  stepNumber: number;
  label: string;
  shortLabel: string;
  title: string;
  talkingPoint: string;
  getHref: (status: DemoWorkspaceStatus) => string;
  matchesPath: (pathname: string, searchParams: URLSearchParams) => boolean;
}

export const DEMO_MODE_TAG = "demo-mode";

export const GUIDED_DEMO_STEPS: GuidedDemoStep[] = [
  {
    id: "upload",
    stepNumber: 1,
    label: "Upload",
    shortLabel: "Upload",
    title: "Multi-Format Upload & Instant Samples",
    talkingPoint:
      "Show PDF, DOCX, PPTX, and image ingestion, quality checks, and quick access to the 5 preloaded academic samples.",
    getHref: () => "/documents/new",
    matchesPath: (pathname) => pathname === "/documents/new",
  },
  {
    id: "results",
    stepNumber: 2,
    label: "Results",
    shortLabel: "Results",
    title: "Split-Pane Study Guide & Reading Levels",
    talkingPoint:
      "Walk through Summary, Key Points, instant Simple / Standard / Detailed explanations, and switch to Scanned Syllabus or Blurry Whiteboard to show quality warnings.",
    getHref: (status) =>
      status.primaryDocumentId ? `/documents/${status.primaryDocumentId}?tab=summary` : "/library",
    matchesPath: (pathname, searchParams) =>
      pathname.startsWith("/documents/") &&
      pathname !== "/documents/new" &&
      searchParams.get("tab") !== "extracted",
  },
  {
    id: "verify",
    stepNumber: 3,
    label: "Verify",
    shortLabel: "Verify",
    title: "Source Verification & Clickable Citations",
    talkingPoint:
      "Click any extracted formula, deadline, or key point to jump to its exact source page, inspect confidence badges, and mark items Verified / Needs review / Incorrect.",
    getHref: (status) =>
      status.primaryDocumentId
        ? `/documents/${status.primaryDocumentId}?tab=extracted`
        : "/library",
    matchesPath: (pathname, searchParams) =>
      pathname.startsWith("/documents/") &&
      pathname !== "/documents/new" &&
      searchParams.get("tab") === "extracted",
  },
  {
    id: "prompt-lab",
    stepNumber: 4,
    label: "Prompt Lab",
    shortLabel: "Prompt Lab",
    title: "3-Column Prompt Benchmarking & Diff",
    talkingPoint:
      "Inspect all 3 preloaded prompt runs side by side with latency, token counts, completeness scores, unique-capture diff highlights, and inline version editing.",
    getHref: () => "/prompt-lab",
    matchesPath: (pathname) => pathname === "/prompt-lab",
  },
  {
    id: "test-cases",
    stepNumber: 5,
    label: "Test Cases",
    shortLabel: "Test Cases",
    title: "Ground-Truth Accuracy & Hallucination Audit",
    talkingPoint:
      "Show all 5 benchmark scenarios evaluated against ground truth, accuracy chart, per-fact pass/fail breakdown, and anti-hallucination verification on the blurry whiteboard.",
    getHref: () => "/test-cases",
    matchesPath: (pathname) => pathname === "/test-cases",
  },
  {
    id: "automation",
    stepNumber: 6,
    label: "Automation",
    shortLabel: "Automation",
    title: "Organized Exports & Master Spreadsheet",
    talkingPoint:
      "Browse auto-generated /outputs/{course}/{date} Markdown & JSON files, inspect the master XLSX/CSV log, and show one-click single file or full ZIP downloads.",
    getHref: () => "/automation",
    matchesPath: (pathname) => pathname === "/automation",
  },
  {
    id: "workflow",
    stepNumber: 7,
    label: "Workflow",
    shortLabel: "Workflow",
    title: "Live Interactive Pipeline Telemetry",
    talkingPoint:
      "Explore the 9-stage React Flow diagram backed by real SQLite stats, click any stage node to inspect recent runs, and export as SVG or PNG.",
    getHref: () => "/workflow",
    matchesPath: (pathname) => pathname === "/workflow",
  },
];
