# StudyLens — Multimodal AI Academic Document Assistant

StudyLens helps university students turn dense PDFs, scanned syllabi, Word assignment briefs, PowerPoint slide decks, and handwritten/whiteboard photos into **source-verified study guides** with clickable citations, structured extraction tables, prompt benchmarking, automated folder/spreadsheet exports, and live pipeline telemetry.

---

## Key Features

- **Multimodal Document Pipeline:** Parses PDFs, DOCX, PPTX, and images (`PNG`/`JPG`/`WEBP`); routes clean text documents through fast text extraction and automatically routes scanned PDFs, embedded slide charts, and photos through Gemini Vision OCR.
- **Split-Pane Results & Source Verification:** Interactive document viewer paired with Summary, Key Points, Simplified Explanation (`Simple / Standard / Detailed`), Grouped Extraction Table, and Image Insights. Clicking any item jumps to its source page/slide and highlights the quote, with persistent `Verified / Needs review / Incorrect` tracking.
- **Difficult-Input Hardening:** Detects scanned PDFs, blurry/low-res/rotated images, partially empty files, mixed-language text, password-protected PDFs, and corrupted files — displays quality ratings (`Readable / Partially readable / Poor`) and never fabricates missing data.
- **Prompt Lab & Multi-Model Comparison (`/prompt-lab`):** Run 3 versioned prompts side by side with latency, token usage, completeness scoring, cross-prompt diff highlights, inline prompt versioning, 1–5 star ratings, and multi-assistant comparisons.
- **Automated Ground-Truth Test Cases (`/test-cases`):** 5 bundled academic sample files in `/samples` evaluated against stored ground-truth facts for accuracy and anti-hallucination verification.
- **Post-Processing Automation (`/automation`):** Auto-organizes `summary.md`, `key_points.md`, and `extracted.json` into `/outputs/{course}/{date}/{filename}/`, appends to `master-index.xlsx` + `master-index.csv`, and optionally syncs to Google Sheets.
- **Interactive Pipeline Workflow (`/workflow`):** Live React Flow diagram backed by SQLite stage telemetry with clickable run logs and SVG/PNG export.
- **Security, Privacy & Auth (`/sign-in`, `/settings`, `/privacy`):** Auth.js v5 (Email + Password + optional Google OAuth), strict per-user data isolation, sliding-window rate limiting, CSRF origin protection, CSP headers, upload sanitisation, ZIP data export, and full document/account deletion.
- **Zero-Signup Interactive Demo (`/demo`):** Try the split-pane PDF viewer and clickable citations immediately from the landing page.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack, `src/proxy.ts`, `src/instrumentation.ts`), React 19, TypeScript (strict)
- **UI & Styling:** Tailwind CSS v4, Radix UI Primitives, Lucide Icons, Sonner Toasts, `@xyflow/react`
- **Database & Auth:** Prisma 6 + SQLite (migrations in `prisma/migrations/`), Auth.js v5 (`next-auth@beta`)
- **AI & Parsing:** Official `@google/genai` SDK (`gemini-2.5-flash` / `gemini-2.5-pro`), `pdfjs-dist`, `mammoth`, `jszip`, `fast-xml-parser`
- **Testing & Quality:** Vitest, ESLint 9, Prettier

---

## Quick Start (Local Setup from a Fresh Clone)

### Prerequisites

- **Node.js 20+** (Node 22 LTS recommended) and **npm 10+**
- Optional: a [Google Gemini API key](https://aistudio.google.com/apikey) (or run offline with `AI_MOCK_MODE="true"`)

### 1. Clone & Configure Environment

```bash
git clone <your-repo-url> studylens
cd studylens
cp .env.example .env
```

Edit `.env` and set at minimum:

```bash
# Generate a secure secret:
openssl rand -base64 32
```

Paste the generated value into `AUTH_SECRET`, and either:

- Set `GEMINI_API_KEY="your-key"` (`AI_MOCK_MODE="false"`), **or**
- Set `AI_MOCK_MODE="true"` to run the entire app offline with deterministic academic fixtures.

### 2. Install Dependencies, Run Migrations & Seed Database

```bash
npm install --legacy-peer-deps
npm run db:setup
```

> `npm run db:setup` runs `prisma generate`, applies all migrations (`prisma migrate deploy`), ensures the 5 sample files in `/samples` exist, and runs the idempotent seed script (`prisma/seed.mjs`) to populate built-in prompts, AI assistant profiles, test cases, and default automation settings.
>
> Want a pre-seeded demo student account (`demo@studylens.app` / `StudyLensDemo!2026`)? Run:
>
> ```bash
> SEED_DEMO_USER=true npm run db:seed
> ```

### 3. Run in Development or Production Mode

**Development (with hot reload):**

```bash
npm run dev
```

**Production build & start:**

```bash
npm run build
npm run start
```

Open [http://localhost:3000](http://localhost:3000):

- Landing page & **"Try it now (Sample PDF)"**: `http://localhost:3000` / `http://localhost:3000/demo`
- Health & monitoring check: `http://localhost:3000/api/health`
- Sign up / workspace: `http://localhost:3000/sign-up`

---

## Environment Variables

All environment variables are validated at runtime via Zod in `src/lib/env.ts` and documented in [`.env.example`](.env.example). **Never expose server secrets using `NEXT_PUBLIC_`.**

| Variable                             | Required | Default                        | Description                                                                   |
| ------------------------------------ | :------: | ------------------------------ | ----------------------------------------------------------------------------- |
| `DATABASE_URL`                       |   Yes    | `file:./dev.db`                | Prisma database connection string (`file:/data/studylens.db` in Docker).      |
| `AUTH_SECRET`                        | **Prod** | Dev fallback                   | 32+ char secret for Auth.js JWT signing (`openssl rand -base64 32`).          |
| `AUTH_URL`                           | **Prod** | `http://localhost:3000`        | Public canonical URL of your deployment.                                      |
| `AUTH_GOOGLE_ID`                     |    No    | `""`                           | Google OAuth Client ID (enables Google Sign-In automatically).                |
| `AUTH_GOOGLE_SECRET`                 |    No    | `""`                           | Google OAuth Client Secret.                                                   |
| `GEMINI_API_KEY`                     | Live AI  | `""`                           | Server-side Gemini API key from Google AI Studio.                             |
| `GEMINI_MODEL`                       |    No    | `gemini-2.5-flash`             | Default Gemini model (`gemini-2.5-flash` or `gemini-2.5-pro`).                |
| `AI_MOCK_MODE`                       |    No    | `false`                        | Set `true` to run offline without a Gemini API key.                           |
| `AI_TIMEOUT_MS`                      |    No    | `45000`                        | Timeout per AI request in milliseconds (`1000`–`180000`).                     |
| `AI_MAX_RETRIES`                     |    No    | `3`                            | Retry count with exponential backoff on transient AI errors (`0`–`6`).        |
| `MAX_UPLOAD_SIZE_MB`                 |    No    | `20`                           | Max accepted document upload size in MB (`1`–`100`).                          |
| `UPLOAD_STORAGE_DIR`                 |    No    | `./storage/uploads`            | Directory for uploaded raw documents.                                         |
| `OUTPUTS_STORAGE_DIR`                |    No    | `./outputs`                    | Directory for automated Markdown/JSON/XLSX/CSV exports.                       |
| `GOOGLE_SHEETS_SPREADSHEET_ID`       |    No    | `""`                           | Target Spreadsheet ID for Google Sheets API v4 sync.                          |
| `GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON` |    No    | `""`                           | Single-line Service Account JSON credentials for Google Sheets API v4.        |
| `GOOGLE_SHEETS_WEBHOOK_URL`          |    No    | `""`                           | Alternative Google Apps Script Web App webhook URL for sheet sync.            |
| `LOG_LEVEL`                          |    No    | `info`                         | Structured log verbosity: `debug` \| `info` \| `warn` \| `error`.             |
| `LOG_FORMAT`                         |    No    | `json` (prod) / `pretty` (dev) | Output format: `json` (log aggregators) or `pretty` (local terminal).         |
| `ERROR_WEBHOOK_URL`                  |    No    | `""`                           | Optional Slack/Discord/custom webhook receiving sanitized 500 & crash alerts. |
| `SEED_DEMO_USER`                     |    No    | `false`                        | Set `true` during `db:seed` to create `demo@studylens.app`.                   |

---

## Database Migrations & Seeding

StudyLens uses Prisma 6 with SQLite migrations stored in `prisma/migrations/`.

```bash
# Apply existing migrations in production / CI / fresh clone
npm run db:migrate:deploy

# Create a new migration after editing prisma/schema.prisma (local dev)
npm run db:migrate

# Run the idempotent seed script (prompts, assistants, 5 test cases, automation settings)
npm run db:seed

# Inspect data in Prisma Studio
npm run db:studio
```

---

## Deployment

### Option 1: Docker & Docker Compose (Recommended for Persistent Self-Hosting)

Docker is the recommended production deployment for StudyLens because SQLite, uploaded documents (`/data/uploads`), and automation outputs (`/data/outputs`) persist cleanly across container restarts and upgrades via a mounted volume. Works on any Docker host (VPS, Fly.io, Railway, Render, Coolify, DigitalOcean).

1. Prepare `.env` with a strong `AUTH_SECRET` and your `GEMINI_API_KEY` (or `AI_MOCK_MODE=true`):

   ```bash
   cp .env.example .env
   # Edit .env and set AUTH_SECRET (openssl rand -base64 32) and GEMINI_API_KEY
   ```

2. Build and start the container:

   ```bash
   docker compose up -d --build
   ```

3. On startup, `docker/entrypoint.sh` automatically:
   - Ensures `/data/uploads` and `/data/outputs` exist inside the `studylens_data` volume
   - Runs `prisma migrate deploy`
   - Runs `node prisma/seed.mjs` (idempotent)
   - Boots Next.js standalone `server.js` on port `3000` as non-root user `nextjs`

4. Verify container health:
   ```bash
   docker compose ps
   curl http://localhost:3000/api/health
   ```

**Standalone Docker build (without Compose):**

```bash
docker build -t studylens:latest .
docker run -d --name studylens \
  -p 3000:3000 \
  -v studylens_data:/data \
  -e AUTH_SECRET="$(openssl rand -base64 32)" \
  -e AUTH_URL="https://your-domain.com" \
  -e GEMINI_API_KEY="your-key" \
  studylens:latest
```

---

### Option 2: Vercel

StudyLens ships with [`vercel.json`](vercel.json) (`installCommand`, `buildCommand`, and 60-second serverless function timeouts for AI/document routes) and `outputFileTracingIncludes` in `next.config.ts` so bundled `/samples` files are traced automatically.

1. Import the repository into [Vercel](https://vercel.com/new).
2. Configure the required Environment Variables in **Project Settings → Environment Variables**:
   - `AUTH_SECRET` (generate with `openssl rand -base64 32`)
   - `AUTH_URL` (`https://<your-project>.vercel.app`)
   - `GEMINI_API_KEY` (or `AI_MOCK_MODE=true`)
   - `LOG_FORMAT=json`, `LOG_LEVEL=info`
   - Optional: `ERROR_WEBHOOK_URL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`
3. **Important — Persistence on Serverless Hosts:**
   - **Quick Preview / Demo:** You can deploy immediately with ephemeral `/tmp` storage (`DATABASE_URL="file:/tmp/studylens.db"`, `UPLOAD_STORAGE_DIR="/tmp/uploads"`, `OUTPUTS_STORAGE_DIR="/tmp/outputs"`), noting that `/tmp` resets on cold starts.
   - **Persistent Production on Vercel:** Switch `datasource db { provider = "postgresql" }` in `prisma/schema.prisma` to a managed Postgres database (e.g. Neon, Supabase, or Vercel Postgres), generate PostgreSQL migrations (`npx prisma migrate dev`), and store binary uploads in object storage (S3/R2/Vercel Blob). Alternatively, deploy the included `Dockerfile` on a persistent container host (Fly.io, Railway, Render, or a VPS) to keep SQLite + local automation folders with zero code changes.

---

## Observability: Structured Logging & Error Monitoring

- **Structured JSON Logger (`src/lib/logger.ts`):** Emits JSON logs with `timestamp`, `level`, `service`, `env`, `scope`, `event`, and `context`. Automatically redacts sensitive fields (`password`, `passwordHash`, `secret`, `token`, `apiKey`, `authorization`, `cookie`, `serviceAccountJson`) before writing to stdout/stderr.
- **Request Correlation (`src/proxy.ts`):** Every `/api/*` request receives an `X-Request-Id` header for tracing across proxy, route handlers, and logs.
- **Server Error Hook (`src/instrumentation.ts`):** Uses Next.js 16's native `register()` and `onRequestError` hooks to capture SSR/route/action crashes, unhandled promise rejections, and uncaught exceptions.
- **Client Crash Reporting (`src/app/global-error.tsx`, `src/app/(app)/error.tsx`, `POST /api/monitoring/error`):** Captures unexpected React error boundary failures into the server monitoring stream.
- **Health & Monitoring Endpoint (`GET /api/health`):** Returns database connectivity, Gemini health, uptime seconds, total/recent error counts, log level, and webhook status — used automatically by Docker `HEALTHCHECK` and uptime monitors.
- **Webhook Alerting (`ERROR_WEBHOOK_URL`):** Configure any Slack, Discord, or custom webhook URL to receive instant sanitized alerts whenever a 500 or uncaught error occurs.

---

## Scripts & Quality Verification

```bash
npm run dev            # Start local Next.js dev server (Turbopack)
npm run build          # Production Next.js build
npm run start          # Start production Next.js server
npm test               # Run Vitest unit & integration test suite
npm run typecheck      # Strict TypeScript check (`tsc --noEmit`)
npm run lint           # ESLint check
npm run format         # Format codebase with Prettier
npm run db:setup       # Generate Prisma client + apply migrations + seed DB
npm run db:seed        # Run idempotent database seed script
npm run samples:generate # Regenerate the 5 bundled sample files in /samples
```

---

## Project Documentation

- [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) — Architecture, data models, design decisions, and phase-by-phase build log.
- [`docs/USER_PROMPTS.md`](docs/USER_PROMPTS.md) — Complete, verbatim chronological record of every raw human prompt used to build StudyLens.
