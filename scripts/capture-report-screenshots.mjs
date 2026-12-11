#!/usr/bin/env node
/**
 * Captures real, high-DPI UI screenshots of StudyLens (all 14 report figures)
 * against a local production Next.js server using an isolated headless Chrome
 * instance over Chrome DevTools Protocol (CDP), using Node's built-in WebSocket.
 *
 * Also records live Gemini API health & live model benchmark timings
 * (gemini-3.5-flash-lite vs. gemini-3.5-flash) without logging any API keys.
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
const CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS_DIR = path.resolve(ROOT, "docs/report-screenshots");
const SCRATCH_DIR =
  "/Users/ninadnileshdeodhare/.gemini/antigravity/brain/3fb1e0c5-3722-42a0-b4de-aa623df901db/scratch";
const PORT = 3055;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const CDP_PORT = 9233;
const CHROME_PROFILE = `/tmp/studylens-shots-profile-${Date.now()}`;

fs.mkdirSync(SHOTS_DIR, { recursive: true });
fs.mkdirSync(SCRATCH_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHttp(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // retry
    }
    await sleep(300);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description || res.exceptionDetails.text || "JS eval error"
      );
    }
    return res.result?.value;
  }

  async navigate(url, waitMs = 1800) {
    await this.send("Page.navigate", { url });
    await sleep(waitMs);
    // Wait for document ready + network settle
    for (let i = 0; i < 20; i++) {
      const ready = await this.eval("document.readyState");
      if (ready === "complete") break;
      await sleep(200);
    }
    await sleep(700);
  }

  async screenshot(filename, { width = 1440, height = 900, scale = 1.5 } = {}) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: scale,
      mobile: false,
    });
    await sleep(300);
    const { data } = await this.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
    });
    const outPath = path.join(SHOTS_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, "base64"));
    const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
    console.log(`[shot] Saved ${filename} (${kb} KB)`);
    return outPath;
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

async function runLiveGeminiBenchmarks() {
  const envRaw = fs.readFileSync(path.resolve(ROOT, ".env"), "utf8");
  const apiKey = envRaw.match(/^GEMINI_API_KEY="([^"]+)"/m)?.[1] ?? "";
  if (!apiKey) return null;

  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey });
  const samplePrompt =
    "You are StudyLens. In 3 concise bullet points strictly from the provided text, summarise: " +
    "PHYS 204 Lecture 7 (Dr. Elena Vance, Oct 14, 2026). First Law: dU = Q - W. " +
    "Second Law (Kelvin-Planck): no cyclic heat engine converts 100% of heat into work. " +
    "Carnot efficiency: eta_max = 1 - (T_c / T_h). For T_h = 600 K and T_c = 300 K, eta_max = 50%. " +
    "Problem Set 4 due Oct 21, 2026 at 17:00 via Gradescope.";

  const results = [];
  for (const modelId of ["gemini-3.5-flash-lite", "gemini-3.5-flash"]) {
    try {
      const t0 = Date.now();
      const res = await ai.models.generateContent({
        model: modelId,
        contents: samplePrompt,
        config: { temperature: 0.1 },
      });
      const latencyMs = Date.now() - t0;
      const usage = res.usageMetadata ?? {};
      const outTokens = usage.candidatesTokenCount ?? 0;
      const totalTokens = usage.totalTokenCount ?? 0;
      const tokPerSec = latencyMs > 0 && outTokens > 0 ? Number(((outTokens * 1000) / latencyMs).toFixed(1)) : 0;
      results.push({
        modelId,
        ok: true,
        latencyMs,
        promptTokens: usage.promptTokenCount ?? 0,
        outputTokens: outTokens,
        thoughtsTokens: usage.thoughtsTokenCount ?? 0,
        totalTokens,
        tokPerSec,
        preview: (res.text ?? "").trim().slice(0, 260),
      });
      console.log(`[live-ai] ${modelId}: ${latencyMs}ms, ${outTokens} out tok (${tokPerSec} tok/s), total=${totalTokens}`);
    } catch (err) {
      results.push({
        modelId,
        ok: false,
        error: err?.message?.slice(0, 160) ?? String(err),
      });
      console.log(`[live-ai] ${modelId} failed:`, err?.message?.slice(0, 120));
    }
  }
  return results;
}

async function main() {
  // 1. Start ephemeral production Next.js server with updated .env
  const nextServer = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(PORT),
      HOSTNAME: "127.0.0.1",
      AUTH_URL: BASE_URL,
      NEXTAUTH_URL: BASE_URL,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  // 2. Launch isolated headless Chrome
  const chromeProc = spawn(
    CHROME_BIN,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${CHROME_PROFILE}`,
      "--window-size=1440,900",
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  let cdp = null;
  try {
    await waitForHttp(`${BASE_URL}/api/health`, 30000);
    const healthRes = await fetch(`${BASE_URL}/api/health?refresh=true`);
    const healthJson = await healthRes.json();
    console.log("[health]", JSON.stringify(healthJson.data?.ai));

    // Wait for Chrome DevTools target list
    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/list`, 15000);
    const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === "page") ?? targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error("Could not find CDP page WebSocket target.");
    }

    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    // --- Figure 4: Zero-signup Interactive Sample Demo (/demo) ---
    await cdp.navigate(`${BASE_URL}/demo`, 2200);
    // Wait for PDF canvas to finish rendering
    for (let i = 0; i < 20; i++) {
      const hasCanvas = await cdp.eval(`Boolean(document.querySelector("canvas")?.width > 100)`);
      if (hasCanvas) break;
      await sleep(300);
    }
    await sleep(600);
    await cdp.screenshot("fig04-landing-demo.png");

    // --- Sign In as demo@studylens.app ---
    await cdp.navigate(`${BASE_URL}/sign-in`, 1200);
    await cdp.eval(`
      (() => {
        try {
          window.localStorage.setItem("studylens_onboarding_tour_v1_completed", "true");
          window.localStorage.setItem("theme", "light");
        } catch {}
        const setVal = (el, val) => {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
          setter.call(el, val);
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        };
        const email = document.querySelector('input[type="email"]');
        const pass = document.querySelector('input[type="password"]');
        if (email) setVal(email, "demo@studylens.app");
        if (pass) setVal(pass, "StudyLensDemo!2026");
        const btn = Array.from(document.querySelectorAll('button[type="submit"]'))[0];
        if (btn) btn.click();
      })()
    `);
    // Wait for redirect to /dashboard
    for (let i = 0; i < 30; i++) {
      const p = await cdp.eval("window.location.pathname");
      if (p.startsWith("/dashboard")) break;
      await sleep(300);
    }
    const postLoginPath = await cdp.eval("window.location.pathname");
    console.log("[auth] Signed in, path =", postLoginPath);

    // Preload Demo Mode via authenticated fetch inside the browser
    const demoStatus = await cdp.eval(`
      fetch("/api/demo-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "load" })
      }).then(r => r.json()).then(j => j.data.status)
    `);
    console.log("[demo] Preloaded:", demoStatus.loadedCount, "primary =", demoStatus.primaryDocumentId);

    // Helper: minimize Guided Demo dock for clean workspace shots, expand it for Fig B5
    const setDockMinimized = async (min) => {
      await cdp.eval(`
        (() => {
          const btn = document.querySelector(
            ${JSON.stringify(min ? 'button[aria-label="Minimize Guided Demo bar"]' : 'button[aria-label="Expand Guided Demo Path bar"]')}
          );
          if (btn) btn.click();
        })()
      `);
      await sleep(250);
    };

    // --- Figure B1: Dashboard ---
    await cdp.navigate(`${BASE_URL}/dashboard`, 1600);
    await setDockMinimized(true);
    await cdp.screenshot("figB1-dashboard.png");

    // --- Figure 5: Upload Workspace (/documents/new) ---
    await cdp.navigate(`${BASE_URL}/documents/new`, 1500);
    await setDockMinimized(true);
    await cdp.screenshot("fig05-upload.png");

    // --- Figure 6: Split-Pane Document Results (/documents/[primary]?tab=summary) ---
    await cdp.navigate(`${BASE_URL}/documents/${demoStatus.primaryDocumentId}?tab=summary`, 2200);
    for (let i = 0; i < 20; i++) {
      const hasCanvas = await cdp.eval(`Boolean(document.querySelector("canvas")?.width > 100)`);
      if (hasCanvas) break;
      await sleep(300);
    }
    await setDockMinimized(true);
    await sleep(500);
    await cdp.screenshot("fig06-results-split.png");

    // --- Figure 7: Source Verification & Citation Highlight ---
    await cdp.navigate(`${BASE_URL}/documents/${demoStatus.primaryDocumentId}?tab=extracted`, 2000);
    for (let i = 0; i < 20; i++) {
      const hasCanvas = await cdp.eval(`Boolean(document.querySelector("canvas")?.width > 100)`);
      if (hasCanvas) break;
      await sleep(300);
    }
    await setDockMinimized(true);
    // Click a source page citation button to activate PDF highlight overlay
    await cdp.eval(`
      (() => {
        const buttons = Array.from(document.querySelectorAll("button"));
        const citeBtn = buttons.find(b => /Page\\s*[12]/i.test(b.textContent || "") && b.textContent.length < 40);
        if (citeBtn) citeBtn.click();
      })()
    `);
    await sleep(700);
    await cdp.screenshot("fig07-source-verify.png");

    // --- Figure B5: Guided Demo Mode Dock (expanded on Results page) ---
    await setDockMinimized(false);
    await sleep(400);
    await cdp.screenshot("figB5-demo-dock.png");

    // --- Figure 8: Blurry Whiteboard Quality Warning Card ---
    await cdp.navigate(`${BASE_URL}/documents/${demoStatus.blurryDocumentId}`, 1800);
    await setDockMinimized(true);
    await sleep(500);
    await cdp.screenshot("fig08-blurry-warning.png");

    // --- Figure 9: Prompt Lab 3-Column Comparison ---
    await cdp.navigate(`${BASE_URL}/prompt-lab`, 1800);
    await setDockMinimized(true);
    await sleep(500);
    await cdp.screenshot("fig09-prompt-lab.png");

    // --- Figure 10: Test Cases Ground-Truth Console ---
    await cdp.navigate(`${BASE_URL}/test-cases`, 1800);
    await setDockMinimized(true);
    await sleep(500);
    await cdp.screenshot("fig10-test-cases.png");

    // --- Figure 11: Automation Console & Outputs Browser ---
    await cdp.navigate(`${BASE_URL}/automation`, 1800);
    await setDockMinimized(true);
    await sleep(500);
    await cdp.screenshot("fig11-automation.png");

    // --- Figure 12: Interactive React Flow Workflow ---
    await cdp.navigate(`${BASE_URL}/workflow`, 2600);
    await setDockMinimized(true);
    // Wait for React Flow nodes to mount & click one stage node to open Stage Inspector
    for (let i = 0; i < 20; i++) {
      const hasNodes = await cdp.eval(`document.querySelectorAll(".react-flow__node").length >= 5`);
      if (hasNodes) break;
      await sleep(300);
    }
    await cdp.eval(`
      (() => {
        const node = document.querySelector(".react-flow__node");
        if (node) node.click();
      })()
    `);
    await sleep(700);
    await cdp.screenshot("fig12-workflow.png");

    // --- Figure B2: Searchable Library ---
    await cdp.navigate(`${BASE_URL}/library`, 1600);
    await setDockMinimized(true);
    await sleep(400);
    await cdp.screenshot("figB2-library.png");

    // --- Figure B4: Settings & Privacy Controls ---
    await cdp.navigate(`${BASE_URL}/settings`, 1600);
    await setDockMinimized(true);
    await sleep(400);
    await cdp.screenshot("figB4-settings-privacy.png");

    // --- Figure B3: Dark Mode + Command Palette (Cmd+K) ---
    await cdp.navigate(`${BASE_URL}/dashboard`, 1500);
    await setDockMinimized(true);
    await cdp.eval(`
      (() => {
        document.documentElement.classList.add("dark");
        const cmdBtn = Array.from(document.querySelectorAll("button")).find(
          b => /search|⌘k|ctrl\\+k/i.test(b.textContent || b.getAttribute("aria-label") || "")
        );
        if (cmdBtn) cmdBtn.click();
      })()
    `);
    await sleep(600);
    await cdp.screenshot("figB3-cmdk-dark.png");

    // --- Run live Gemini benchmark comparison (real measured timings!) ---
    const liveBenchmarks = await runLiveGeminiBenchmarks();
    fs.writeFileSync(
      path.join(SCRATCH_DIR, "live-gemini-benchmarks.json"),
      JSON.stringify(
        {
          capturedAt: new Date().toISOString(),
          healthAi: healthJson.data?.ai ?? null,
          benchmarks: liveBenchmarks,
        },
        null,
        2
      )
    );
    console.log("[done] Captured all 14 real screenshots + live Gemini benchmarks!");
  } finally {
    cdp?.close();
    chromeProc.kill("SIGTERM");
    nextServer.kill("SIGTERM");
    await sleep(400);
    fs.rmSync(CHROME_PROFILE, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("[capture] Failed:", err);
  process.exit(1);
});
