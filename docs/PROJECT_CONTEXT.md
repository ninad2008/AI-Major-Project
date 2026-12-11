# StudyLens — Project Context & Architecture Log

> **Product:** StudyLens — Multimodal AI Academic Document Assistant
> **Core Promise:** Upload PDFs, Word documents (`.docx`), presentation slides (`.pptx`), and images (including low-quality scans) to generate simplified explanations, summaries, key points, and structured data—with every extracted fact verifiable against the original source.

---

## 1. Tech Stack & Architectural Boundaries

| Layer            | Choice                                                                                                     | Rationale                                                                                                                  |
| :--------------- | :--------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| **Framework**    | Next.js 16 (App Router) + React 19 + TypeScript (strict)                                                   | Server Components for zero-secret data fetching, Route Handlers for server-only AI & file APIs.                            |
| **Styling & UI** | Tailwind CSS v4 + shadcn/ui conventions (Radix Primitives, `cva`, `lucide-react`, `sonner`, `next-themes`) | Calm academic visual system with WCAG AA contrast, keyboard navigation, and light/dark mode.                               |
| **Database**     | Prisma ORM (`6.19.3`) + SQLite (`prisma/dev.db`)                                                           | Zero-friction local relational persistence with full enums, foreign keys, cascades, and indexes.                           |
| **AI Layer**     | Server-side Gemini Multimodal API (`@google/genai`, Phase 3)                                               | API key stored exclusively in `.env`, accessed via `src/lib/env.ts` (`import "server-only"`), never exposed to the client. |
| **Code Quality** | ESLint 9 (`eslint-config-next` + `eslint-config-prettier`) + Prettier (`prettier-plugin-tailwindcss`)      | Consistent formatting, strict TypeScript (`tsc --noEmit`), and clean lint checks.                                          |

---

## 2. Database Schema (`prisma/schema.prisma`)

- **`Collection`**: Course/subject folders (`id`, `name`, `description`, `color`).
- **`Document`**: Uploaded academic files (`type`: `PDF` | `DOCX` | `PPTX` | `IMAGE`, `status`: `UPLOADED` | `PARSING` | `ANALYZING` | `READY` | `FAILED`, `scanQuality`, `storagePath`, `pageCount`).
- **`SourceUnit`**: Normalized addressable source segments (`unitIndex`, `unitLabel`, `textContent`, `htmlContent`, `metadataJson`) enabling search and deterministic citation anchoring.
- **`AnalysisRun`**: Versioned Gemini extraction runs (`explanationLevel`: `SIMPLE` | `STANDARD` | `EXAM_READY`, `executiveSummary`, `topicsJson`, `scanNotes`, `isActive`).
- **`ExtractedItem`**: Structured study outputs (`SUMMARY_CLAIM`, `KEY_POINT`, `CONCEPT_EXPLANATION`, `DEFINITION`, `FORMULA`, `TIMELINE_EVENT`, `STATISTIC`).
- **`ExtractedTable`**: Structured tabular extractions (`headersJson`, `rowsJson`) ready for CSV/JSON export.
- **`Citation`**: Source-grounding records linking any `ExtractedItem`, `ExtractedTable`, or `ChatMessage` back to exact `pageNumber`, `anchorId`, `quote`, optional normalized `boundingBoxJson`, `confidence`, and `verificationStatus` (`UNREVIEWED` | `VERIFIED` | `FLAGGED`).
- **`ChatMessage`**: Grounded per-document Q&A messages with `notFoundInSource` guard and linked `Citation`s.

---

## 3. Design System Decisions ("Modern Editorial Library")

- **Primary Color:** Academic Teal — `#1B5E63` (light mode, ~7.5:1 contrast with white) / `#52AFB5` (dark mode, ~7.8:1 contrast with dark ink).
- **Neutrals:** Warm archival paper (`#FAF9F6`) & white cards in light mode; quiet ink-slate (`#111415` / `#171B1D`) in dark mode to reduce eye strain during long reading sessions.
- **Verification Semantics:** Sage green (`--verified`), Ochre amber (`--warning` for low OCR confidence), Editorial crimson (`--destructive` for flagged discrepancies), Paper highlighter gold (`--highlight` for verbatim source passages). All badges pair color with icons and text.
- **Typography:** `Source Serif 4` (editorial display/headings), `Inter` (UI/body), `JetBrains Mono` (citations, page anchors, formulas).
- **Reusable Components Built:** `Button`, `Card`, `Badge`, `Dialog`, `Tabs`, `Toaster` (Sonner), `Skeleton` (+ `DocumentCardSkeleton`), `EmptyState`, `ErrorState`, `ThemeToggle`, `AppShell`.

---

## 4. Phase History

### Phase 1 — Project Scaffold, Database & Design System _(Completed)_

- Scaffolded Next.js (App Router), TypeScript strict mode, Tailwind CSS v4, ESLint 9, Prettier, and `components.json`.
- Created `.env.example` and server-only Zod environment validation (`src/lib/env.ts`).
- Modeled full Prisma + SQLite schema (`prisma/schema.prisma`) and ran initial migration (`20261203193421_init`).
- Implemented `GET /api/health` checking live SQLite connectivity and boolean `geminiConfigured` status.
- Created calm academic design system with light/dark mode, WCAG AA contrast tokens, typography scale, and all core UI primitives.
- Built `/` Workspace overview (live DB metrics + empty state) and `/design-preview` showcasing every reusable component interactively.

### Phase 1.5 — Marketing Landing Page & Authenticated App Shell _(Completed)_

- Split Next.js App Router into dedicated route groups:
  - `(marketing)`: Editorial marketing header (`MarketingHeader`) + footer (`MarketingFooter`), hosting `/` (Hero with interactive split-pane source-verification preview, 3-step How It Works, Supported Formats, 6-card Feature Grid, accessible FAQ Accordion, bottom CTA) and `/design-preview`.
  - `(app)`: Authenticated workspace shell (`WorkspaceShell`) with collapsible desktop sidebar, sticky top bar with dynamic breadcrumbs & live `/api/health` System Status dialog, accessible Radix Dialog mobile slide-over drawer, and mobile bottom quick navigation.
- Implemented all 8 routed workspace pages:
  - `/dashboard` (live SQLite stats + quick links + empty state)
  - `/documents/new`, `/library`, `/prompt-lab`, `/test-cases`, `/workflow`, `/automation` (structured workspace stubs)
  - `/settings` (live read-only server environment & appearance controls)
- Extracted reusable `SystemStatusDialog`, `WorkspaceNav` config, and `WorkspaceStubPage`.

### Phase 2 — Multi-Format Upload, Storage & Parsing Service _(Completed)_

- Updated Prisma schema (`20261203195237_add_parsing_metadata_and_embedded_assets`) adding `PARSED` status, `Document.requiresVisionOcr`, `Document.metadataJson`, and `EmbeddedAsset` table.
- Built shared validation (`src/lib/upload-validation.ts`) enforcing `PDF, DOCX, PPTX, PNG, JPG, WEBP`, `20 MB` max size, and server-side magic-byte signature verification.
- Built path-traversal-safe local file storage (`src/lib/storage.ts`) for originals and extracted embedded images.
- Built modular server-side parsers (`src/lib/parsers/`):
  - **PDF (`pdf.ts`):** `pdfjs-dist` legacy Node parser extracting per-page text, metadata, embedded image operators/PNG extraction, and heuristic scanned-PDF detection (`evaluatePdfScanStatus` flagging low/no-text PDFs with `requiresVisionOcr = true`).
  - **DOCX (`docx.ts`):** `mammoth` + `jszip` + `fast-xml-parser` extracting anchored HTML/text sections, OOXML metadata, and `word/media/*` embedded images with dimensions.
  - **PPTX (`pptx.ts`):** `jszip` + `fast-xml-parser` extracting naturally sorted slide text, linked speaker notes (`notesSlide*.xml`), OOXML metadata, and slide-mapped `ppt/media/*` embedded images.
  - **Image (`image.ts` + `image-utils.ts`):** Pure-TS PNG/JPEG/WEBP dimension & resolution quality inspection flagging images for Gemini Vision/OCR.
- Built API routes: `GET/POST /api/documents`, `GET/PATCH/DELETE /api/documents/[id]`, `GET /api/documents/[id]/file`, and `GET/POST /api/collections`.
- Built the `/documents/new` multi-file upload experience (`NewDocumentUploader` + `client-file-preview.ts` using local `/pdf.worker.min.mjs`) featuring drag-and-drop & file picker, real XHR upload progress, client-side PDF page thumbnails, image previews, PPTX slide counts, inline course creation, and parsed OCR flag feedback. Wired `/library` and `/dashboard` to live SQLite documents.
- Added Vitest unit test suite (`src/lib/parsers/__tests__/parsers.test.ts`) with synthetic binary PDF (digital + scanned), DOCX, PPTX, and PNG/JPEG/WEBP fixtures (`9/9` tests passing).

### Phase 3A — Server-Side Multimodal Gemini AI Service & Health Check _(Completed)_

- Installed `@google/genai` and extended server-only env configuration (`AI_MOCK_MODE`, `AI_TIMEOUT_MS`, `AI_MAX_RETRIES`) in `.env.example` and `src/lib/env.ts`.
- Built unified server-side AI service (`src/lib/ai/`):
  - **Single Typed Interface (`service.ts`, `types.ts`):** `aiService.generate<TOutput>({ operation, prompt, systemInstruction, attachments, responseSchema, zodSchema, ... })` supporting text, multimodal images/PDFs, and runtime Zod-validated structured JSON schema output.
  - **Resilience:** Exponential backoff with jitter on retryable errors (`429`, `5xx`, timeouts, transient network errors), immediate fail on non-retryable auth/safety errors, per-attempt `AbortController` timeouts, and student-friendly error normalization (`AiServiceError`).
  - **Observability (`logger.ts`):** Structured per-call token usage (`promptTokens`, `outputTokens`, `totalTokens`), latency (`latencyMs`), attempts, and route path logging + server ring buffer (`getRecentAiCallMetrics`).
  - **Offline Demo Mock Mode (`mock-provider.ts`):** Toggled via `AI_MOCK_MODE=true`; synthesizes schema-conforming JSON and realistic token/latency metrics without requiring an API key or network access.
  - **Text vs. Vision Routing (`routing.ts`, `document-runner.ts`):** `resolveDocumentAiRoute` routes digital PDF/DOCX/PPTX to the fast `text` path and routes scanned PDFs (`requiresVisionOcr = true`), images, and image-only decks/docs to the multimodal `vision` path.
- Upgraded `GET /api/health` (plus `SystemStatusDialog` and `/settings`) to verify both SQLite and live/mock AI connectivity with latency, mode, error codes, and `?refresh=true` re-test support.
- Added Vitest unit tests (`src/lib/ai/__tests__/ai-service.test.ts`); `17/17` total tests passing.

### Phase 3B — Versioned Prompt Registry _(Completed)_

- Migrated Prisma schema (`20261203201051_add_prompt_registry`) adding `PromptKind`, `PromptTemplate`, and immutable versioned `PromptVersion` records (`activeVersion`, `version`, `versionTag`, `systemInstruction`, `userPromptTemplate`, `outputSchemaJson`, `temperature`, `changeNotes`).
- Authored three separate versioned prompt modules (`v1 / 1.0.0`), each enforcing strict anti-hallucination rules (never invent facts, mark missing/unreadable content as `"not found"` / `"unclear"`, return strict JSON validated with Zod + Gemini `responseSchema`):
  1. `src/lib/prompts/document-summarisation.ts` — short summary, detailed summary, cited key points, and "explain like I'm a first-year student" breakdown.
  2. `src/lib/prompts/image-understanding.ts` — objective image description, verbatim visible-text transcription, diagram/chart/table interpretation, and explicit uncertainty list.
  3. `src/lib/prompts/information-extraction.ts` — structured JSON of dates, deadlines, names, definitions, formulas, grading criteria, and action items, each with a `sourceReference` (page/slide/region + quote) and `confidence` score (`0..1`).
- Built DB-backed registry & execution runner (`src/lib/prompts/registry.ts`) with idempotent seeding (`ensureBuiltInPromptsSeeded`), immutable version creation (`createPromptVersion`), rollback/activation (`activatePromptVersion`), and typed `runRegisteredPrompt`.
- Added REST endpoints (`GET /api/prompts`, `GET/PATCH /api/prompts/[slug]`, `POST /api/prompts/[slug]/versions`), wired `/prompt-lab` to display the live DB-backed registry, and added Vitest unit tests (`22/22` total tests passing).

### Phase 3C — Background Processing Pipeline, SSE Status & Per-Step Retry _(Completed)_

- Migrated Prisma schema (`20261203201736_add_processing_pipeline_jobs`) adding `ProcessingJob` (`QUEUED`, `PARSING`, `ANALYZING`, `EXTRACTING`, `DONE`, `FAILED`, `hasPartialFailure`, `routePath`, `routeReason`) and `ProcessingStep` (`PARSE`, `SUMMARISATION`, `IMAGE_UNDERSTANDING`, `INFORMATION_EXTRACTION`, per-step `outputJson`, `attemptCount`, `latencyMs`, `totalTokens`, `errorCode`, `errorMessage`).
- Built background pipeline orchestrator (`src/lib/pipeline/runner.ts`) + normalized DB result persistence (`src/lib/pipeline/persist-results.ts`):
  - Upload (`POST /api/documents`) saves the file, creates a `QUEUED` `ProcessingJob`, enqueues async background execution (`enqueuePipelineJob`), and returns `201` immediately.
  - Pipeline runs `Parse & Route (text vs vision) → Document Summarisation → Image Understanding → Information Extraction → Zod Validation → Save Results`.
  - Partial failure isolation: each of the three prompts runs in its own isolated `try/catch`; if one fails, sibling steps still validate and save cleanly (`status = DONE`, `hasPartialFailure = true`).
  - Per-step retry (`retryPipelineStep` + `POST /api/jobs/[id]/steps/[stepKey]/retry`): re-runs only the selected step without overwriting succeeded sibling steps, then recalculates final job status.
- Added real-time status APIs: `GET /api/jobs/[id]` (polling/snapshot) and `GET /api/jobs/[id]/stream` (Server-Sent Events with change detection, keep-alive heartbeats, and terminal close).
- Built live `JobPipelineTracker` (`src/components/pipeline/job-pipeline-tracker.tsx` with SSE + automatic polling fallback, live stage bar, per-step Retry buttons, and tabbed results inspector), integrated into `/documents/new` and the new `/documents/[id]` results page.
- Added end-to-end Vitest pipeline tests (`src/lib/pipeline/__tests__/pipeline.test.ts`) verifying text path, scanned PDF vision path, partial failure isolation, and per-step retry (`25/25` total tests passing).

### Phase 4 — Split-Pane Document Results Workspace _(Completed)_

- Built the flagship split-pane `/documents/[id]` results workspace (`DocumentResultsWorkspace`, widened `1440px` desktop canvas with sticky left source viewer and mobile/tablet segmented `AI Insights` / `Original Source` switcher).
- Built format-specific left-pane original document viewers (`src/components/viewer/`):
  - **PDF (`pdf-source-viewer.tsx`):** High-DPI `pdfjs-dist` canvas renderer with page jump input, Prev/Next, zoom controls (`70%–220%`), and click-to-jump citation navigation.
  - **Images (`image-source-viewer.tsx`):** Zoom (`50%–250%`), 90° rotate, and **Enhance Scan** contrast toggle for low-quality photos/scans.
  - **Slides (`slide-deck-viewer.tsx`):** 16:9 presentation slide canvas with speaker notes, slide strip navigation, and automatic quote highlighting.
  - **DOCX (`docx-source-viewer.tsx`):** Editorial section reader with section jump pills, smooth scroll, and quote highlighting.
  - **Citation Spotlight Banner (`source-viewer.tsx`):** Clicking any source pill in the right pane highlights the verbatim quote and navigates the left viewer directly to that page/slide/section.
- Built 5 right-pane academic insight tabs with copy buttons (`CopyButton`) and skeleton loaders (`SplitWorkspaceSkeleton`, `InsightTabSkeleton`, `loading.tsx`):
  1. **Summary:** Short Executive Brief + Detailed Academic Summary + Missing/Unclear transparency callout.
  2. **Key Points:** Numbered, source-cited takeaways with clickable Verify pills, confidence badges, and Copy All Markdown.
  3. **Simplified Explanation (`explanation-tab.tsx` + `POST /api/documents/[id]/explanation`):** Accessible `Simple / Standard / Detailed` reading-level toggle that regenerates and caches tailored explanations via Gemini (and offline mock mode) with skeleton loading.
  4. **Extracted Information (`extracted-info-table.tsx`):** Grouped, filterable table across all 7 categories (Dates, Deadlines, Names, Definitions, Formulas, Grading Criteria, Action Items) with live search, category pills, confidence filter, clickable source jump pills, and Copy Markdown Table / Copy JSON.
  5. **Image Insights:** Visual description, legibility badge, region-by-region transcribed text, diagram/chart/table interpretations (with HTML table rendering), and explicit model uncertainties.

### Phase 4B — Source Verification Engine & Persistence _(Completed)_

- Migrated Prisma schema (`20261204063000_add_source_verification_controls`) extending `VerificationStatus` with `INCORRECT` and `NEEDS_REVIEW` and adding a unique `(documentId, itemKey)` key on `Citation` for deterministic per-item verification persistence (preserved across step retries in `persist-results.ts`).
- Built verification APIs: `GET/PATCH /api/documents/[id]/verifications` (deterministic upsert by `itemKey`) and `PATCH /api/citations/[id]`.
- Upgraded all 4 left-pane original document viewers with real source highlighting & auto-scroll:
  - **PDF (`pdf-source-viewer.tsx`):** Projects `pdfjs-dist` text-layer coordinates onto exact pixel highlight overlays for matched quotes + regional overlay fallback for scanned PDFs, scrolling smoothly into view.
  - **Images (`image-source-viewer.tsx`):** Renders spatial highlight overlay boxes (`parseRegionToOverlayBox`) with floating region labels and auto-scroll.
  - **Slides & DOCX (`slide-deck-viewer.tsx`, `docx-source-viewer.tsx`):** Fuzzy quote matching (`findBestQuoteMatch`) with `<mark>` highlights and smooth `scrollIntoView`.
- Built `ConfidenceBadge` (`High` / `Medium` / `Low`), per-item `VerificationControl` (`Verified` / `Needs review` / `Incorrect` with optimistic DB persistence + rollback), and `VerificationSummaryPanel` (`X of Y items verified`, multi-segment progress bar, and prioritized low-confidence/flagged review queue).
- Wired verification controls across all Key Points and all 7 Extracted Information categories (plus status & confidence filters in `ExtractedInfoTable`), and added Vitest suite (`src/lib/__tests__/verification.test.ts`; `30/30` total tests passing).

### Phase 4C — Difficult-Input Hardening & Quality Indicators _(Completed)_

- Migrated Prisma schema (`20261204064500_add_document_quality_and_diagnostics`) adding `DocumentQualityRating` (`READABLE` | `PARTIALLY_READABLE` | `POOR`), `Document.diagnosticsJson`, and `Document.manualNotes`.
- Built unified difficult-input diagnostics engine (`src/lib/document-quality.ts`) and hardened all 4 parsers (`pdf.ts`, `docx.ts`, `pptx.ts`, `image.ts`, `image-utils.ts`) to detect and classify:
  1. **Scanned documents** (`SCANNED_DOCUMENT` → auto-routed to Vision/OCR)
  2. **Blurry or rotated images** (`BLURRY_OR_ROTATED_IMAGE` via resolution heuristics + JPEG EXIF Orientation tag `0x0112` parsing)
  3. **Partially empty & completely empty documents** (`PARTIALLY_EMPTY_DOCUMENT`, listing exact blank page/slide numbers; completely empty files halt before AI to guarantee zero fabrication)
  4. **Mixed-language text** (`MIXED_LANGUAGE_TEXT`, detecting multi-script Unicode and bilingual Latin prose)
  5. **Password-protected PDFs** (`PASSWORD_PROTECTED_PDF`, halts cleanly before AI with zero fabrication)
  6. **Corrupted/truncated files** (`CORRUPTED_FILE` across PDF, DOCX, PPTX, and truncated PNG/JPEG/WEBP, halts cleanly before AI)
- Added real recovery next-step APIs:
  - `POST /api/documents/[id]/replace` (in-place file re-upload & fresh pipeline run)
  - `POST /api/documents/[id]/reprocess` (`{ forceVision: true }` to force Gemini Vision/OCR mode)
  - `PATCH /api/documents/[id]/manual-edit` (save manual notes & unit transcription edits, optionally re-analyzing)
- Built `QualityBadge` (`Readable` / `Partially readable` / `Poor`) across `/documents/[id]`, `/library`, `/dashboard`, and upload status cards, plus `DocumentDiagnosticsCard` with clear in-app warnings, AI readability scope, and working Re-upload / Retry with Vision Mode / Edit Manually actions.
- Added Vitest suite (`src/lib/__tests__/difficult-inputs.test.ts`) verifying all 6 edge cases and zero-fabrication guards (`36/36` total tests passing).

### Phase 5A — Prompt Lab Studio & Multi-Model Assistant Comparison _(Completed)_

- Migrated Prisma schema (`20261204065500_add_prompt_lab_and_assistants`) adding `PromptLabRun` (persisting per-document side-by-side prompt experiments, version/custom draft flags, latency, token counts, completeness score, and 1–5 star `userRating`) and `AssistantProfile` (multi-model/provider comparison registry storing only `.env` variable names in `apiKeyEnvVar`, never raw secrets).
- Built Prompt Lab analytics & assistant comparison services (`src/lib/prompt-lab/`):
  - **`analytics.ts`:** `computeCompletenessScore` (0–100 rubric + per-criterion checklist tailored to Summarisation, Image Understanding, and Information Extraction) and `computeCrossPromptDiff` (extracts semantic signals per column and surfaces unique captures each prompt caught that the other two missed alongside shared overlap).
  - **`assistants.ts`:** Idempotent seeding of built-in Gemini profiles (`Gemini 2.5 Flash`, `Gemini 2.5 Pro`, `Gemini 2.0 Flash`), `listAssistantProfiles` with live `envKeyConfigured` status, and `compareAssistantsOnDocument` supporting Gemini models, custom OpenAI-compatible endpoints, and realistic offline `AI_MOCK_MODE` demos.
- Added 5 REST endpoints: `POST /api/prompt-lab/run`, `PATCH /api/prompt-lab/runs/[id]/rating`, `POST /api/prompt-lab/compare`, `GET/POST /api/assistants`, and `PATCH/DELETE /api/assistants/[id]`.
- Built the full `/prompt-lab` Studio (`PromptLabStudio`, `PromptColumnCard`, `CompareAssistantsPanel`, widened `1440px` workspace layout):
  - Document picker, `Run All 3 Prompts` button, and 3 side-by-side prompt columns showing prompt text & version switcher, inline prompt editor (`Test Draft` + `Save v{N} & Re-run` backed by `POST /api/prompts/[slug]/versions`), formatted/JSON output toggle, copy button, latency, token count, completeness score breakdown, persisted 1–5 star rating, and toggleable Diff Highlights showing unique captures per prompt.
  - **Compare AI Assistants mode:** Runs the selected prompt & document across multiple configured assistants and displays a structured comparison table of capabilities (vision, strict JSON schema, context window), speed (`ms`, `tok/s`, fastest badge), token count, completeness score, strengths & limitations, and expandable output inspection.
- Wired multi-model management (`AssistantProfilesPanel`) into `/settings` so users can enable/disable models, inspect env key status, and add/remove custom Gemini or OpenAI-compatible assistant profiles.
- Added Vitest suite (`src/lib/prompt-lab/__tests__/prompt-lab.test.ts`; `40/40` total tests passing).

### Phase 5B — Extraction Test Cases & Ground-Truth Benchmark Suite _(Completed)_

- Generated 5 realistic, spec-compliant academic sample files in `/samples` (via reproducible `scripts/generate-samples.mjs`):
  1. `samples/01-clean-lecture-notes.pdf` — 2-page digital PDF (PHYS 204 Thermodynamics & Carnot Heat Engines, formulas, definitions, worked example, deadlines).
  2. `samples/02-scanned-syllabus.pdf` — Image-only scanned PDF of ECON 101 syllabus (zero embedded text stream → triggers `SCANNED_DOCUMENT` & Gemini Vision/OCR path).
  3. `samples/03-assignment-brief.docx` — Valid OOXML `.docx` (CS 310 Raft Consensus assignment brief with 3 phased milestones, rubric weights, late policy, action items).
  4. `samples/04-slides-with-diagrams.pptx` — Valid 4-slide OOXML `.pptx` with speaker notes and an embedded Training vs. Validation Loss chart PNG (`ppt/media/chart1.png`).
  5. `samples/05-blurry-whiteboard-timetable.png` — Low-resolution (`460×300px`), slightly blurred whiteboard timetable photo with an intentionally smeared/cropped bottom-right seminar room (`BLURRY_OR_ROTATED_IMAGE` + anti-hallucination honesty check).
- Migrated Prisma schema (`20261204071000_add_test_cases`) adding `TestCase` (seeded with ground-truth facts per scenario) and `TestCaseRun` (persisting accuracy score, per-fact pass/fail breakdown, hallucination flags, actual route/quality, latency, tokens, and `documentId` link to the ingested source).
- Built Test Cases engine (`src/lib/test-cases/`):
  - **`scenarios.ts`:** 5 benchmark scenarios with structured `GroundTruthFact` assertions including `mustFlagUnclear` & `forbiddenPatterns` anti-hallucination rules.
  - **`evaluator.ts`:** Deterministic ground-truth comparator producing per-fact Pass/Fail + matched AI evidence excerpts, accuracy %, and hallucination detection (fabricated unreadable content, out-of-bounds page citations, unverified quantitative claims, ungrounded high-confidence claims).
  - **`runner.ts`:** Idempotent DB seeding + real end-to-end pipeline execution (`runSingleTestCase`, `runAllTestCases`) supporting both live Gemini multimodal execution and document-grounded offline `AI_MOCK_MODE`.
- Added REST endpoints: `GET /api/test-cases`, `POST /api/test-cases/run`, and `GET /api/test-cases/[slug]/sample`.
- Built the `/test-cases` Evaluation Console (`TestCasesDashboard`, `ResultsChart`, `TestCaseCard`): overall KPI strip, interactive SVG Accuracy/Latency bar chart with 80% target reference line, `Run test` & live sequential `Run all (5)` controls, per-fact pass/fail table, hallucination audit banner, direct sample file preview, and clickable **Inspect Source** links to `/documents/[id]`.
- Added Vitest suite (`src/lib/test-cases/__tests__/test-cases.test.ts`; `43/43` total tests passing).

### Phase 6A — Post-Processing Automation, Master Spreadsheets & Output Browser _(Completed)_

- Extended `.env.example` and `src/lib/env.ts` with `OUTPUTS_STORAGE_DIR` (default `./outputs`) and optional server-only Google Sheets sync variables (`GOOGLE_SHEETS_SPREADSHEET_ID`, `GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON`, `GOOGLE_SHEETS_WEBHOOK_URL`) + boolean `getGoogleSheetsConfigStatus()`.
- Migrated Prisma schema (`20261204072500_add_automation_system`) adding `AutomationSettings` (global toggle, AI course categorisation rule, fallback category, per-destination toggles for Local Folder / Master Spreadsheet / Google Sheets, and tab name) and `AutomationRun` (timestamped run log with per-destination statuses, written file paths, row summaries, and duration).
- Built Automation engine (`src/lib/automation/`):
  - **`spreadsheet.ts`:** RFC-4180 CSV serializer/parser + spec-compliant OOXML `.xlsx` generator (`buildMasterXlsxBuffer` with frozen Academic Teal header row) tracking `filename`, `type`, `date`, `summary`, `key dates`, `deadlines`, `confidence`, and `verification status`.
  - **`google-sheets.ts`:** Optional Google Sheets sync supporting both Google Sheets API v4 (RS256 service-account JWT via `node:crypto`) and Apps Script webhook URLs, cleanly skipping when unconfigured.
  - **`outputs-fs.ts`:** Path-traversal-safe `/outputs` directory tree scanner (`listOutputFileTree`) and ZIP archiver (`buildOutputsZipBuffer`) for full or per-folder ZIP downloads.
  - **`engine.ts`:** Course/category auto-classification (Collection name → explicit course code regex → live Gemini classifier → subject heuristics), structured `/outputs/{course or category}/{YYYY-MM-DD}/{filename}/` exports (`summary.md`, `extracted.json`, `key_points.md`), master spreadsheet append, and isolated per-destination error handling.
- Hooked automatic execution into `src/lib/pipeline/runner.ts` right after `finalizeJobStatus` completes a document with `status = DONE` (isolated in `try/catch` so automation never disrupts document processing).
- Added 5 REST routes: `GET /api/automation`, `PATCH /api/automation/settings`, `POST /api/automation/run`, `GET /api/automation/files/download`, and `GET /api/automation/files/zip`.
- Built `/automation` console (`AutomationConsole`, `OutputsFileBrowser`) featuring accessible rule switches, per-destination toggles, manual single/bulk export controls, interactive `/outputs` file tree with inline preview + single-file & ZIP downloads, and timestamped Run Log.
- Added Vitest suite (`src/lib/automation/__tests__/automation.test.ts`; `46/46` total tests passing).

### Phase 6B — Interactive Workflow Diagram & Live Stage Telemetry _(Completed)_

- Installed `@xyflow/react` and widened `WorkspaceShell` (`max-w-[1440px]`) for `/workflow`.
- Built server-side live pipeline telemetry aggregator (`src/lib/workflow/telemetry.ts`) + `GET /api/workflow` aggregating real SQLite metrics across all 9 stages (`Upload`, `Parse`, `Route Text/Vision`, `Summarise`, `Image Understand`, `Extract`, `Validate`, `Verify`, `Save to Folders/Sheets`): processed counts, average latency, failure rates, token totals, active job counts, and recent per-stage logs with document links and error messages.
- Built crisp vector SVG & 2× high-DPI PNG exporter (`src/lib/workflow/export-diagram.ts`) preserving dragged node positions, light/dark theme styling, bezier connectors, and live stats snapshot.
- Built the `/workflow` interactive React Flow studio (`WorkflowCanvas`, `PipelineStageNode`, `StageInspector`) with drag/zoom/minimap, live 10s auto-refresh toggle + manual Refresh, Reset Layout, animated active edges, clickable stage inspector showing recent runs & logs, and **Export SVG** / **Export PNG** buttons.
- Added Vitest suite (`src/lib/workflow/__tests__/workflow.test.ts`; `48/48` total tests passing).

### Phase 7 — Upgraded Dashboard, Searchable Library & Global Command Palette (`Cmd+K`) _(Completed)_

- Migrated Prisma schema (`20261204074000_add_document_tags`) adding `Document.tagsJson` for custom user tags.
- Built deep Library & Dashboard query layer (`src/lib/library/query.ts`, `types.ts`):
  - Full-text search across titles, filenames, tags, short/detailed summaries, key points, and all 7 extracted categories (dates, deadlines, names, definitions, formulas, grading criteria, action items) with contextual `matchSnippet` previews.
  - Multi-dimensional filtering by document format (`PDF`/`DOCX`/`PPTX`/`IMAGE`), course collection, date range (`24H`/`7D`/`30D`), readability quality (`Readable`/`Partially readable`/`Poor`), and tags.
  - Dashboard aggregator surfacing live processing stats (ready/active/failed counts, text vs. vision split, avg processing time, verified citation progress, automation exports) and a prioritized **Items Needing Review** queue (flagged/incorrect/low-confidence citations + degraded/failed documents).
- Added 3 API routes: `GET /api/library`, `PATCH /api/documents/[id]/tags`, and `POST /api/documents/bulk` (supporting bulk delete with local file cleanup and bulk ZIP export containing per-document `summary.md`, `key_points.md`, `extracted.json`, and `selected-documents-index.csv`).
- Upgraded `/dashboard` (`QuickUploadCard` drag-and-drop widget + Processing Stats strip + Recent Documents + Items Needing Review queue) and `/library` (`LibraryWorkspace` with Grid/List view toggle, live deep search, multi-filters, inline tag editor, and bulk export/delete with confirmation modal).
- Built global **Command Palette (`Cmd+K` / `Ctrl+K`)** (`src/components/layout/command-palette.tsx`) integrated into `WorkspaceShell`, supporting live document/summary/extracted search, keyboard navigation (`↑↓`/`Enter`/`Esc`), workspace navigation, theme toggle, and ZIP export shortcut.
- Added Vitest suite (`src/lib/library/__tests__/library.test.ts`; `51/51` total tests passing).

### Phase 8 — Auth.js Authentication, Per-User Isolation, Security Hardening & Privacy Settings _(Completed)_

- Installed Auth.js v5 (`next-auth@beta`) + `@auth/prisma-adapter` and migrated Prisma schema (`20261204080000_add_auth_and_user_isolation`) adding `User` (with `passwordHash`, `preferredModel`, `defaultReadingLevel`, `privacyAcknowledgedAt`), `Account`, `Session`, `VerificationToken`, and `userId` foreign keys on `Document`, `Collection`, `PromptLabRun`, and `AutomationRun`.
- Configured Auth.js (`src/auth.ts`, `src/app/api/auth/[...nextauth]/route.ts`, `src/app/api/auth/register/route.ts`, `src/lib/password.ts`, `src/lib/auth-session.ts`):
  - **Email + Password** (`scrypt` salted hashing + `timingSafeEqual`, Zod-validated registration with privacy acknowledgment).
  - **Google OAuth** (activates automatically when `AUTH_GOOGLE_ID` & `AUTH_GOOGLE_SECRET` are configured in `.env`).
  - Dedicated `/sign-in`, `/sign-up`, and public `/privacy` pages + signed-in profile and Sign Out controls in `WorkspaceShell`.
- Implemented production security hardening (`src/lib/security.ts`, `next.config.ts`, Next.js 16 `src/proxy.ts`):
  - **Rate Limiting:** Sliding-window per-client/bucket limiter (`auth`, `upload`, `ai`, `api`) returning `429` with `X-RateLimit-*` & `Retry-After` headers.
  - **CSRF Protection:** Same-origin `Origin`/`Referer` + `Sec-Fetch-Site` verification on all state-changing `/api/*` routes.
  - **Upload Sanitisation:** Strips path traversal, null bytes, control chars, and Unicode BiDi RLO spoofing characters alongside magic-byte verification.
  - **Secure HTTP Headers:** Strict CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
- Enforced **per-user data isolation** (`src/lib/ownership.ts`) across `(app)` layout, all workspace pages, and all document/collection/job/library/workflow/automation/prompt-lab API routes.
- Upgraded `/settings` (`AccountSettingsPanel`, `PrivacyNoticeCard`) and added Account APIs (`GET/PATCH /api/account/preferences`, `GET /api/account/export` ZIP, `DELETE /api/account/documents` removing both disk files and DB records, `DELETE /api/account` with typed `DELETE` confirmation).
- Added Vitest suite (`src/lib/__tests__/security-auth.test.ts`; `56/56` total tests passing).

### Phase 9 — Quality Pass, Interactive Sample Demo, Onboarding Tour & Lighthouse 100 Audit _(Completed)_

- **Interactive "Try it now" Sample Demo (`/demo`) & Landing CTA:**
  - Created `GET /api/demo/sample` streaming the bundled `samples/01-clean-lecture-notes.pdf` with immutable HTTP caching (`Cache-Control: public, max-age=86400, stale-while-revalidate=604800`) and `X-Content-Type-Options: nosniff`.
  - Built `src/app/(marketing)/demo/page.tsx` and `src/components/marketing/interactive-sample-demo.tsx`: zero-signup split-pane workspace using the real `PdfSourceViewer` (`fileUrlOverride` support), clickable source-verification pills jumping to Page 1 / Page 2, `Simple / Standard / Detailed` reading-level toggle, structured Extracted Information table, Copy buttons, mobile pane switcher, and Sonner toasts.
  - Added prominent **"Try it now (Sample PDF)"** CTAs in both the Hero and Bottom CTA sections of `src/app/(marketing)/page.tsx`.
- **First-Time Onboarding Tour & Consistent App Boundaries:**
  - Built accessible 5-step Radix Dialog tour (`src/components/layout/onboarding-tour.tsx`) auto-launching once for first-time users (`studylens_onboarding_tour_v1_completed` in `localStorage`) and reopenable anytime via the `?` help button in `WorkspaceShell`.
  - Added consistent workspace loading skeleton (`src/app/(app)/loading.tsx`) and branded error recovery boundary (`src/app/(app)/error.tsx`).
- **Performance, Lazy Loading, Accessibility & SEO Optimization:**
  - Lazy-loaded `PdfSourceViewer` (`pdfjs-dist`) via `next/dynamic` (`ssr: false` + skeleton) in `src/components/viewer/source-viewer.tsx` and `WorkflowCanvas` (`@xyflow/react`) via `src/components/workflow/workflow-loader.tsx`.
  - Enabled gzip/brotli `compress: true` and `experimental.optimizePackageImports` (`lucide-react`, `@xyflow/react`) in `next.config.ts`.
  - Added `src/app/robots.ts`, `src/app/sitemap.ts`, `viewport` (`themeColor`) in `src/app/layout.tsx`, `src/app/icon.svg`, and `public/favicon.ico`.
  - Fixed heading hierarchy (`<h2>` instead of skipped `<h3>`) in `src/components/marketing/marketing-footer.tsx` and `src/components/marketing/interactive-sample-demo.tsx`.
- **Verified Production Lighthouse Audit (All Categories 99–100):**
  - `/` (Desktop): Performance **100** | Accessibility **100** | Best Practices **100** | SEO **100**
  - `/` (Mobile): Performance **99** | Accessibility **100** | Best Practices **100** | SEO **100**
  - `/demo` (Desktop): Performance **100** | Accessibility **100** | Best Practices **100** | SEO **100**
  - `/sign-in` (Desktop): Performance **100** | Accessibility **100** | Best Practices **100** | SEO **100**
  - Full validation (`npm run format && npm test && npx next typegen && npm run typecheck && npm run lint && npm run build`) passed with `56/56` tests green and zero warnings/errors.

### Phase 10 — Deployment Preparation, Observability & Fresh-Clone Verification _(Completed)_

- **Structured Logging & Basic Error Monitoring:**
  - Built `src/lib/logger.ts`: scoped structured logger (`LOG_LEVEL`, `LOG_FORMAT=json|pretty`) with recursive secret/token redaction (preserving numeric LLM token counts like `promptTokens`/`outputTokens`/`totalTokens`).
  - Built `src/lib/monitoring.ts`: in-memory error ring buffer (`captureServerError`, `getMonitoringSummary`), uptime tracking, and optional non-blocking webhook alerting (`ERROR_WEBHOOK_URL`).
  - Added Next.js 16 `src/instrumentation.ts` (`register()` boot log + process error hooks + native `onRequestError` server error hook).
  - Added client crash reporting (`POST /api/monitoring/error`, `src/app/global-error.tsx`, wired `src/app/(app)/error.tsx`), request-ID correlation (`X-Request-Id` in `src/proxy.ts`), unified `src/lib/errors.ts` & `src/lib/ai/logger.ts`, and extended `GET /api/health` with `monitoring` telemetry.
  - Added Vitest suite (`src/lib/__tests__/monitoring-logger.test.ts`; `59/59` total tests passing).
- **Idempotent Database Seed & Migration Scripts:**
  - Created `prisma/seed.mjs` (zero-extra-dependency ESM) idempotently seeding 3 built-in prompt templates/v1 versions, 3 AI assistant profiles, 5 extraction test cases, default `AutomationSettings`, missing `/samples` fixtures, and an optional demo user (`SEED_DEMO_USER=true`).
  - Added `postinstall`, `db:migrate:deploy`, `db:seed`, `db:setup`, `samples:generate`, and `start:standalone` scripts to `package.json`.
- **Docker, Docker Compose & Vercel Deployment Packaging:**
  - Updated `next.config.ts` with conditional `output: "standalone"` (`BUILD_STANDALONE=true`) and `outputFileTracingIncludes` for `/samples/**/*`.
  - Created multi-stage production `Dockerfile` (`node:22-bookworm-slim`, non-root `nextjs` user, persistent `/data` volume, `HEALTHCHECK`), `.dockerignore`, `docker/entrypoint.sh` (auto-migrate + seed + standalone `server.js`), `docker-compose.yml`, and `vercel.json` (60s API `maxDuration`).
  - Documented all environment variables in `.env.example` and authored comprehensive setup, migration, Docker, Vercel, and observability instructions in `README.md`.
- **Verified End-to-End Fresh Clone:**
  - Simulated a clean clone with zero `node_modules`/`.next`/`.env`/`*.db`, executed the `README.md` commands verbatim (`cp .env.example .env`, `npm install --legacy-peer-deps`, `npm run db:setup`, `SEED_DEMO_USER=true npm run db:seed`, `npm run build`, `npm run start`), and verified live HTTP 200/202 responses, `X-Request-Id`, security headers, JSON structured logs, and error monitoring counter increment.

### Phase 11 — Demo Mode & Guided Walkthrough Path _(Completed)_

- **Offline Demo Workspace Preloader & Reset Engine (`src/lib/demo-mode/manager.ts`, `types.ts`):**
  - Preloads all 5 bundled `/samples` documents (`01-clean-lecture-notes.pdf`, `02-scanned-syllabus.pdf`, `03-assignment-brief.docx`, `04-slides-with-diagrams.pptx`, `05-blurry-whiteboard-timetable.png`) through the real parsing, pipeline, evaluation, and automation engines using deterministic scenario mocks (`~1.7s` total, zero external API calls).
  - Pre-populates `Simple / Standard / Detailed` reading-level explanations on the primary lecture PDF, realistic initial citation verification progress, 3 side-by-side `PromptLabRun` comparisons, 5 `TestCaseRun` evaluations, organized `/outputs/{course}/{date}` + master XLSX/CSV automation files, and live 9-stage `/workflow` telemetry.
  - Strictly tags demo documents with `"demo-mode"` so Reset and Exit (`clearDemoWorkspace`) clean up only demo records/files while preserving personal user documents.
- **API & Guided Walkthrough UI (`src/app/api/demo-mode/route.ts`, `src/components/layout/demo-mode-controller.tsx`, `src/components/upload/demo-preloaded-samples-card.tsx`):**
  - Added authenticated `GET /api/demo-mode` and `POST /api/demo-mode` (`load` | `reset` | `clear`).
  - Added top-bar **Demo Mode** toggle in `WorkspaceShell` (`src/app/(app)/layout.tsx` server-hydrates initial status), collapsible **Guided Demo Path** bottom dock covering all 7 stops (**1. Upload → 2. Results → 3. Verify → 4. Prompt Lab → 5. Test Cases → 6. Automation → 7. Workflow**) with presenter talking-point cues, 5-sample quick-switcher pills, `Prev`/`Next` navigation, one-click **Reset**, and **Exit** controls.
  - Added `?tab=` deep-linking in `DocumentResultsWorkspace` and a preloaded 5-sample quick-jump card on `/documents/new`.
- **Verification:** Added Vitest suite (`src/lib/demo-mode/__tests__/demo-mode.test.ts`; `60/60` total tests passing across 14 suites), zero TypeScript/ESLint warnings or errors, clean production build.
