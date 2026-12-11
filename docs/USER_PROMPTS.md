# StudyLens — Raw Human Prompt History

This document records **every single raw, unedited human prompt** given to the AI assistant in exact chronological order to plan, build, test, harden, deploy, and document the entire **StudyLens** project.

- **Total Raw Prompts:** 20

## Prompt 1
**Topic:** Project Architecture & Implementation Plan  

```text
You are a senior full-stack engineer and product designer. We are building "[PRODUCT NAME, e.g. StudyLens]", a market-ready web app: a Multimodal AI Academic Document Assistant for students.

Core function: users upload PDFs, Word docs (.docx), presentation slides (.pptx), and images (including scanned/low-quality ones). The AI extracts important information and generates simplified explanations, summaries, key points, and structured data. Users can verify every extracted fact against the original source.

Stack: Next.js (App Router) + TypeScript + Tailwind + shadcn/ui, Prisma + SQLite, Gemini API (multimodal) via server-side routes only. API keys live in .env and never reach the client.

Rules for the whole project:
- Production quality: clean architecture, typed code, error handling, loading/empty/error states on everything.
- Responsive and accessible (WCAG AA).
- No placeholder "lorem ipsum" or fake buttons. Every visible feature must work.
- Create a /docs/PROJECT_CONTEXT.md that records the architecture and decisions, and update it after each phase.

Do not build anything yet. First produce a plan: folder structure, data models, API routes, and page list. Wait for my approval.
```

## Prompt 2
**Topic:** Project Scaffold, Design System & /design-preview  

```text
Approved. Scaffold the project. Set up Next.js, Tailwind, shadcn/ui, Prisma + SQLite, ESLint/Prettier, and an .env.example. Create a design system: a calm academic-but-modern look, a primary color, a neutral palette, dark/light mode, a typography scale, and reusable components (Button, Card, Badge, Dialog, Tabs, Toast, Skeleton, Empty State). Add a /design-preview page showing all components. Make sure the app runs and open it in the browser to verify.
```

## Prompt 3
**Topic:** Marketing Landing Page & Authenticated App Shell  

```text
Build a polished marketing landing page (hero, how it works in 3 steps, supported formats, feature grid, FAQ, footer) and the authenticated app shell: sidebar (Dashboard, New Document, Library, Prompt Lab, Test Cases, Workflow, Automation, Settings), top bar, and mobile nav. Pages can be stubs for now but must route correctly. Keep the copy professional and student-focused.
```

## Prompt 4
**Topic:** New Document Upload & Multi-Format Parsing Service  

```text
Build the "New Document" page: drag-and-drop and file picker supporting PDF, DOCX, PPTX, PNG, JPG, WEBP. Validate type and size (max 20MB), show upload progress, file previews (PDF page thumbnails, image preview, slide count), and allow multiple files. On the backend, store files and create Document records in Prisma. Write a parsing service that extracts: text per page/slide (PDF, DOCX, PPTX), embedded images, and metadata. Detect scanned PDFs (little or no extractable text) and flag them for the vision/OCR path. Add unit tests for the parsers.
```

## Prompt 5
**Topic:** Server-Side Gemini Multimodal AI Service & /api/health  

```text
Create a server-side AI service wrapping the Gemini multimodal API. Requirements: a single typed interface (generate with text + images + structured JSON schema output), retries with backoff, timeouts, token/latency logging per call, graceful error messages, and a mock mode toggled by env var for offline demos. Route logic: text-based docs go through text; scanned PDFs and images go through the vision path. Add a /api/health route that checks the AI connection.
```

## Prompt 6
**Topic:** Versioned Prompt Registry (3 Core Prompts)  

```text
Build a versioned Prompt Registry (stored in DB, editable in UI later) with three distinct, well-engineered prompts:

1. DOCUMENT SUMMARISATION: outputs a short summary, a detailed summary, key points, and a "explain like I'm a first-year student" simplified explanation.
2. IMAGE UNDERSTANDING: describes the image, transcribes visible text, interprets diagrams/charts/tables, and states what it is uncertain about.
3. INFORMATION EXTRACTION: outputs structured JSON of dates, deadlines, names, definitions, formulas, grading criteria, and action items, each with a source reference (page/slide/region) and a confidence score.

Each prompt must instruct the model to never invent information, to mark missing or unreadable content as "not found" or "unclear", and to return strict JSON validated with Zod. Create each prompt as a separate file with a version number.
```

## Prompt 7
**Topic:** End-to-End Background Processing Pipeline  

```text
Wire everything into a processing pipeline: upload, then parse, then route (text or vision), then run the three prompts, then validate JSON, then save results. Run it as a background job with live status (Queued, Parsing, Analyzing, Extracting, Done, Failed) shown on the UI via polling or SSE. Handle partial failures (one prompt fails, the others still save) and allow a retry per step.
```

## Prompt 8
**Topic:** Split-Pane Document Results Page  

```text
Build the document results page with a split layout. Left: the original document viewer (PDF pages, slides, or image). Right: tabs for Summary, Key Points, Simplified Explanation, Extracted Information (a grouped, filterable table), and Image Insights. Add copy buttons, a reading-level toggle (Simple / Standard / Detailed that re-generates the explanation), and a skeleton loading state. Make it look like a premium product.
```

## Prompt 9
**Topic:** Source Verification & Persistence  

```text
Add source verification. Every extracted item and key point links to its origin: clicking it scrolls the left viewer to the page/slide and highlights the source text or region. Show a confidence badge (High / Medium / Low), and for each item a "Verified / Incorrect / Needs review" control the user can set. Add a "Verification Summary" panel (X of Y items verified, low-confidence items to review first). Persist verification status in the DB.
```

## Prompt 10
**Topic:** Difficult-Input Hardening & Quality Indicators  

```text
Harden the app for difficult inputs: scanned documents, blurry or rotated images, partially empty documents, mixed-language text, password-protected PDFs, and corrupted files. For each case, detect it, show a clear in-app warning card explaining what happened and what the AI could or couldn't read, never fabricate content, and offer a next step (re-upload, retry with vision mode, edit manually). Add a quality indicator (Readable / Partially readable / Poor) to each document.
```

## Prompt 11
**Topic:** Prompt Lab & Multi-Model Assistant Comparison  

```text
Build the "Prompt Lab" page. The user picks a document and runs the three prompts (or custom variants) side by side. Show the outputs in three columns with: the prompt text and version, the output, latency, token count, a completeness score, and a user rating (1-5). Include a diff/highlight view that shows what each prompt captured that the others missed. Allow editing a prompt, saving it as a new version, and re-running it. Add a "Compare AI assistants" mode that, when configured with multiple models/providers in Settings, runs the same input across them and compares capabilities, speed, and limitations in a table.
```

## Prompt 12
**Topic:** Test Cases Page & 5 Bundled Sample Scenarios  

```text
Build the "Test Cases" page. Seed 5 realistic test scenarios with bundled sample files in /samples (generate them yourself): (1) clean text PDF lecture notes, (2) scanned PDF of a printed syllabus, (3) DOCX assignment brief with deadlines, (4) PPTX slides with charts/diagrams, (5) blurry/incomplete image of a timetable or whiteboard. For each, store the expected key facts as ground truth. Add a "Run test" and "Run all" button that processes the file, compares the AI output to the ground truth, and shows pass/fail per fact, an accuracy score, hallucination flags, and links to the source. Show an overall results dashboard with a chart.
```

## Prompt 13
**Topic:** Post-Processing Automation System  

```text
Build the Automation system. After each document is processed, automatically:
1. Save outputs into an organised folder structure on the server (/outputs/{course or category}/{date}/{filename}/ with summary.md, extracted.json, and key_points.md).
2. Append a row to a master spreadsheet (XLSX + CSV) with: filename, type, date, summary, key dates, deadlines, confidence, verification status.
3. Optionally sync to Google Sheets if credentials are configured.
Add an "Automation" page with rules (auto-categorise by course using AI, toggles per destination), a run log with timestamps/status, a file browser for outputs, and download buttons (single file and ZIP of everything).
```

## Prompt 14
**Topic:** Interactive Pipeline Workflow Diagram  

```text
Build a "Workflow" page showing an interactive, live diagram of the pipeline (Upload, Parse, Route text/vision, Summarise, Image Understand, Extract, Validate, Verify, Save to folders/Sheets). Use React Flow or a similar library. Nodes show real stats from the DB (count processed, avg time, failure rate), and clicking a node shows its recent runs and logs. Add an export-as-PNG/SVG button.
```

## Prompt 15
**Topic:** Upgraded Dashboard, Searchable Library & Cmd+K  

```text
Build the Dashboard (recent documents, processing stats, items needing review, quick upload) and the Library (grid/list view, search across summaries and extracted data, filters by type/course/date/quality, tags, bulk delete/export). Add a global command palette (Cmd+K).
```

## Prompt 16
**Topic:** Authentication, User Isolation, Security & Privacy Settings  

```text
Add authentication (email + Google via Auth.js), per-user data isolation, and a Settings page (API/model config, default reading level, automation preferences, data export, delete account). Add rate limiting, upload sanitisation, CSRF protection, secure headers, input validation on every route, and a privacy notice explaining how documents are handled. Add a delete-my-documents feature that removes files and DB records.
```

## Prompt 17
**Topic:** Quality Pass, Accessibility, Onboarding, Sample Demo & Lighthouse  

```text
Do a full quality pass: responsive checks at mobile/tablet/desktop, keyboard navigation, ARIA labels, color contrast, dark mode correctness, consistent empty/error/loading states, toasts, an onboarding tour for first-time users, and a sample-document "Try it now" button on the landing page. Optimise performance (lazy loading, caching, streaming results). Run Lighthouse and fix issues scoring below 90.
```

## Prompt 18
**Topic:** End-to-End Browser QA Request  

```text
Using the browser, act as a QA tester. Walk through every user flow end to end: sign up, upload each of the 5 sample files, view results, verify items, run Prompt Lab, run all test cases, check automation outputs, and view the Workflow page. Record bugs, fix them, and re-test. Save screenshots and a summary of what was tested.
```

## Prompt 19
**Topic:** Deployment Readiness, Docker, Vercel, Seed, Logging & Fresh-Clone Check  

```text
Prepare for deployment: production build, environment variable documentation, a Dockerfile and docker-compose, a seed script, migrations, and a README with setup and run instructions. Deploy-ready for Vercel or a Docker host. Add basic error monitoring and structured logging. Verify that a fresh clone follows the README and runs successfully.
```

## Prompt 20
**Topic:** Demo Mode & Guided Walkthrough Path  

```text
Add a "Demo Mode" that preloads the five sample documents with their processed results, so I can record a smooth walkthrough without waiting on API calls. Include a guided demo path (upload, results, verify, Prompt Lab, test cases, automation, workflow) with a reset button.
```

