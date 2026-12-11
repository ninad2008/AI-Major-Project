"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderTree,
  History,
  Loader2,
  Play,
  Settings2,
  Sparkles,
  XCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OutputsFileBrowser } from "@/components/automation/outputs-file-browser";
import { cn } from "@/lib/utils";
import type {
  AutomationRunDTO,
  AutomationSettingsDTO,
  OutputFileNode,
} from "@/lib/automation/types";

interface ReadyDocOption {
  id: string;
  title: string;
  originalFilename: string;
  type: string;
  createdAt: string;
}

interface AutomationConsoleProps {
  initialSettings: AutomationSettingsDTO;
  googleSheetsStatus: { configured: boolean; mode: "service-account" | "webhook" | "none" };
  initialRuns: AutomationRunDTO[];
  initialFileTree: {
    nodes: OutputFileNode[];
    totalFiles: number;
    totalBytes: number;
    hasMasterCsv: boolean;
    hasMasterXlsx: boolean;
  };
  readyDocuments: ReadyDocOption[];
}

function ToggleSwitch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "focus-visible:ring-ring relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-primary" : "bg-muted-foreground/30"
      )}
    >
      <span
        className={cn(
          "bg-background pointer-events-none block size-5 rounded-full shadow-xs ring-0 transition-transform",
          checked ? "translate-x-5" : "translate-x-0"
        )}
      />
    </button>
  );
}

function StatusPill({ status, label }: { status: string; label?: string }) {
  const norm = status.toUpperCase();
  const isOk =
    norm === "SUCCEEDED" || norm === "WRITTEN" || norm === "APPENDED" || norm === "SYNCED";
  const isWarn = norm === "PARTIAL" || norm === "SKIPPED";
  const isErr = norm === "FAILED";

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1 font-mono text-[10.5px]",
        isOk && "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
        isWarn && "border-border bg-muted text-muted-foreground",
        isErr && "border-destructive/30 bg-destructive/10 text-destructive"
      )}
    >
      {isOk ? (
        <CheckCircle2 className="size-3" />
      ) : isErr ? (
        <XCircle className="size-3" />
      ) : (
        <AlertTriangle className="size-3" />
      )}
      {label ? `${label}: ${norm}` : norm}
    </Badge>
  );
}

export function AutomationConsole({
  initialSettings,
  googleSheetsStatus,
  initialRuns,
  initialFileTree,
  readyDocuments,
}: AutomationConsoleProps) {
  const [settings, setSettings] = React.useState(initialSettings);
  const [runs, setRuns] = React.useState(initialRuns);
  const [fileTree, setFileTree] = React.useState(initialFileTree);
  const [savingSettings, setSavingSettings] = React.useState(false);
  const [selectedDocId, setSelectedDocId] = React.useState(readyDocuments[0]?.id ?? "");
  const [runningManual, setRunningManual] = React.useState(false);
  const [defaultCategoryInput, setDefaultCategoryInput] = React.useState(
    initialSettings.defaultCategory
  );
  const [tabNameInput, setTabNameInput] = React.useState(initialSettings.googleSheetTabName);

  const patchSettings = React.useCallback(
    async (patch: Partial<AutomationSettingsDTO>, toastLabel?: string) => {
      setSavingSettings(true);
      try {
        const res = await fetch("/api/automation/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message ?? "Failed to update settings.");
        setSettings(data.settings);
        if (toastLabel) toast.success(toastLabel);
      } catch (err) {
        toast.error("Could not save rule", {
          description: err instanceof Error ? err.message : "Unknown error",
        });
      } finally {
        setSavingSettings(false);
      }
    },
    []
  );

  const handleRunManual = async (exportAllReady = false) => {
    if (!exportAllReady && !selectedDocId) {
      toast.error("Select a processed document first.");
      return;
    }

    setRunningManual(true);
    try {
      const res = await fetch("/api/automation/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          exportAllReady ? { exportAllReady: true } : { documentId: selectedDocId }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Automation run failed.");

      setRuns(data.runs);
      setFileTree(data.fileTree);

      if (exportAllReady) {
        const count = data.createdRuns?.length ?? 0;
        toast.success(`Exported ${count} processed document${count === 1 ? "" : "s"}`, {
          description: "Organised folders and master XLSX/CSV spreadsheets updated.",
        });
      } else {
        const r: AutomationRunDTO = data.run;
        toast.success(`Automation completed for ${r.filename}`, {
          description: `Saved under /outputs/${r.outputDir ?? r.category}`,
        });
      }
    } catch (err) {
      toast.error("Automation failed", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setRunningManual(false);
    }
  };

  const succeededRuns = runs.filter((r) => r.status === "SUCCEEDED").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="gap-1">
              <Zap className="size-3.5" aria-hidden="true" />
              Post-Processing Automation
            </Badge>
            <Badge
              variant="outline"
              className={cn(
                "font-mono text-[11px]",
                settings.enabled
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "text-muted-foreground"
              )}
            >
              {settings.enabled ? "Auto-Run Active" : "Paused"}
            </Badge>
          </div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">
            Export &amp; Archive Automation
          </h1>
          <p className="text-muted-foreground max-w-2xl text-sm">
            After every document finishes processing, automatically organise Markdown &amp; JSON
            outputs into{" "}
            <code className="bg-muted rounded px-1 py-0.5 font-mono text-xs">
              /outputs/&#123;course&#125;/&#123;date&#125;/&#123;filename&#125;/
            </code>
            , append to the master XLSX/CSV index, and optionally sync to Google Sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {fileTree.hasMasterXlsx && (
            <Button variant="outline" size="sm" asChild>
              <a href="/api/automation/files/download?path=master-index.xlsx">
                <FileSpreadsheet className="mr-1.5 size-3.5" aria-hidden="true" />
                Master XLSX
              </a>
            </Button>
          )}
          {fileTree.hasMasterCsv && (
            <Button variant="outline" size="sm" asChild>
              <a href="/api/automation/files/download?path=master-index.csv">
                <Download className="mr-1.5 size-3.5" aria-hidden="true" />
                Master CSV
              </a>
            </Button>
          )}
          <Button size="sm" asChild={fileTree.totalFiles > 0} disabled={fileTree.totalFiles === 0}>
            {fileTree.totalFiles > 0 ? (
              <a href="/api/automation/files/zip">
                <Archive className="mr-1.5 size-3.5" aria-hidden="true" />
                Download All (ZIP)
              </a>
            ) : (
              <span>
                <Archive className="mr-1.5 inline size-3.5" aria-hidden="true" />
                Download All (ZIP)
              </span>
            )}
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-muted-foreground text-xs font-medium">Automation Runs</p>
            <p className="mt-1 font-mono text-2xl font-semibold">{runs.length}</p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              {succeededRuns} succeeded across destinations
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-muted-foreground text-xs font-medium">Files in /outputs</p>
            <p className="mt-1 font-mono text-2xl font-semibold">{fileTree.totalFiles}</p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Markdown, JSON &amp; master workbooks
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-muted-foreground text-xs font-medium">Master Spreadsheet</p>
            <p className="mt-1 font-mono text-2xl font-semibold">
              {fileTree.hasMasterXlsx ? "Ready" : "Pending"}
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              XLSX + CSV (8 structured columns)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-muted-foreground text-xs font-medium">Google Sheets Sync</p>
            <p className="mt-1 font-mono text-2xl font-semibold">
              {googleSheetsStatus.configured
                ? settings.syncGoogleSheets
                  ? "Enabled"
                  : "Standby"
                : "Not Set"}
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              {googleSheetsStatus.configured
                ? `Mode: ${googleSheetsStatus.mode}`
                : "Optional .env credentials"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Manual Run / Backfill Strip */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <label htmlFor="manual-doc-select" className="text-xs font-semibold">
              Run Manually:
            </label>
            {readyDocuments.length > 0 ? (
              <select
                id="manual-doc-select"
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                className="border-input bg-background max-w-md flex-1 rounded-md border px-2.5 py-1.5 text-xs"
              >
                {readyDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title} ({doc.originalFilename})
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-muted-foreground text-xs">
                No processed documents yet —{" "}
                <Link href="/documents/new" className="text-primary underline">
                  upload a document
                </Link>{" "}
                first.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={runningManual || readyDocuments.length === 0}
              onClick={() => void handleRunManual(false)}
            >
              {runningManual ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <Play className="mr-1.5 size-3.5" />
              )}
              Run for Selected
            </Button>
            <Button
              size="sm"
              disabled={runningManual || readyDocuments.length === 0}
              onClick={() => void handleRunManual(true)}
            >
              {runningManual ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <Zap className="mr-1.5 size-3.5" />
              )}
              Export All Ready ({readyDocuments.length})
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Main Tabbed Console */}
      <Tabs defaultValue="rules" className="space-y-4">
        <TabsList>
          <TabsTrigger value="rules" className="gap-1.5">
            <Settings2 className="size-3.5" /> Rules &amp; Destinations
          </TabsTrigger>
          <TabsTrigger value="files" className="gap-1.5">
            <FolderTree className="size-3.5" /> Output Files ({fileTree.totalFiles})
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5">
            <History className="size-3.5" /> Run Log ({runs.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Rules & Destinations */}
        <TabsContent value="rules" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Core Automation Rules */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="text-primary size-4" />
                  Categorisation &amp; Trigger Rules
                </CardTitle>
                <CardDescription>
                  Control automatic execution after pipeline completion and AI course folder
                  routing.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">Run automatically after each document</p>
                    <p className="text-muted-foreground text-xs">
                      Triggers immediately when a document pipeline completes with status Ready.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.enabled}
                    disabled={savingSettings}
                    label="Enable automatic post-processing"
                    onChange={(next) =>
                      void patchSettings(
                        { enabled: next },
                        next ? "Automation enabled" : "Automation paused"
                      )
                    }
                  />
                </div>

                <div className="flex items-start justify-between gap-4 border-t pt-4">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">Auto-categorise by course using AI</p>
                    <p className="text-muted-foreground text-xs">
                      Uses course folders first, detects course codes (e.g. PHYS-204, CS-310), and
                      classifies uncategorised files with Gemini.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.autoCategoriseByCourse}
                    disabled={savingSettings}
                    label="Auto-categorise by course using AI"
                    onChange={(next) =>
                      void patchSettings(
                        { autoCategoriseByCourse: next },
                        next
                          ? "AI course categorisation enabled"
                          : "AI course categorisation disabled"
                      )
                    }
                  />
                </div>

                <div className="space-y-2 border-t pt-4">
                  <label htmlFor="default-category" className="text-xs font-medium">
                    Fallback Category Folder
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="default-category"
                      type="text"
                      value={defaultCategoryInput}
                      onChange={(e) => setDefaultCategoryInput(e.target.value)}
                      className="border-input bg-background flex-1 rounded-md border px-2.5 py-1.5 font-mono text-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={savingSettings}
                      onClick={() =>
                        void patchSettings(
                          { defaultCategory: defaultCategoryInput },
                          "Fallback category saved"
                        )
                      }
                    >
                      Save
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Per-Destination Toggles */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FolderTree className="text-primary size-4" />
                  Export Destinations
                </CardTitle>
                <CardDescription>
                  Toggle each destination independently—if one fails, sibling destinations still
                  complete.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Destination 1: Local folder */}
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">1. Organised Server Folder (`/outputs`)</p>
                    <p className="text-muted-foreground text-xs">
                      Writes <code className="font-mono">summary.md</code>,{" "}
                      <code className="font-mono">extracted.json</code>, and{" "}
                      <code className="font-mono">key_points.md</code> under{" "}
                      <code className="font-mono">
                        /outputs/&#123;course&#125;/&#123;date&#125;/&#123;filename&#125;/
                      </code>
                      .
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.saveLocalOutputs}
                    disabled={savingSettings}
                    label="Save organised server outputs"
                    onChange={(next) =>
                      void patchSettings(
                        { saveLocalOutputs: next },
                        next ? "Local folder export enabled" : "Local folder export disabled"
                      )
                    }
                  />
                </div>

                {/* Destination 2: Master Spreadsheet */}
                <div className="flex items-start justify-between gap-4 border-t pt-4">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">2. Master Spreadsheet (XLSX + CSV)</p>
                    <p className="text-muted-foreground text-xs">
                      Appends filename, type, date, summary, key dates, deadlines, confidence, and
                      verification status to <code className="font-mono">master-index.xlsx</code>{" "}
                      &amp; <code className="font-mono">master-index.csv</code>.
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.updateMasterSpreadsheet}
                    disabled={savingSettings}
                    label="Update master XLSX and CSV spreadsheet"
                    onChange={(next) =>
                      void patchSettings(
                        { updateMasterSpreadsheet: next },
                        next ? "Master spreadsheet enabled" : "Master spreadsheet disabled"
                      )
                    }
                  />
                </div>

                {/* Destination 3: Optional Google Sheets */}
                <div className="space-y-3 border-t pt-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">3. Google Sheets Sync (Optional)</p>
                        <Badge
                          variant="outline"
                          className={cn(
                            "gap-1 font-mono text-[10px]",
                            googleSheetsStatus.configured
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "text-muted-foreground"
                          )}
                        >
                          <Cloud className="size-3" />
                          {googleSheetsStatus.configured
                            ? `Configured (${googleSheetsStatus.mode})`
                            : "Credentials not set in .env"}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground text-xs">
                        Set <code className="font-mono">GOOGLE_SHEETS_SPREADSHEET_ID</code> +{" "}
                        <code className="font-mono">GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON</code> (or{" "}
                        <code className="font-mono">GOOGLE_SHEETS_WEBHOOK_URL</code>) in{" "}
                        <code className="font-mono">.env</code>.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.syncGoogleSheets}
                      disabled={savingSettings}
                      label="Sync rows to Google Sheets"
                      onChange={(next) =>
                        void patchSettings(
                          { syncGoogleSheets: next },
                          next ? "Google Sheets sync enabled" : "Google Sheets sync disabled"
                        )
                      }
                    />
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={tabNameInput}
                      onChange={(e) => setTabNameInput(e.target.value)}
                      placeholder="StudyLens Log"
                      aria-label="Google Sheets tab name"
                      className="border-input bg-background flex-1 rounded-md border px-2.5 py-1.5 font-mono text-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={savingSettings}
                      onClick={() =>
                        void patchSettings(
                          { googleSheetTabName: tabNameInput },
                          "Google Sheet tab name saved"
                        )
                      }
                    >
                      Save Tab
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 2: File Browser */}
        <TabsContent value="files">
          <OutputsFileBrowser
            nodes={fileTree.nodes}
            totalFiles={fileTree.totalFiles}
            totalBytes={fileTree.totalBytes}
          />
        </TabsContent>

        {/* Tab 3: Run Log */}
        <TabsContent value="logs">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Automation Run Log</CardTitle>
              <CardDescription>
                Timestamped audit trail of every automatic and manual export run.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {runs.length === 0 ? (
                <p className="text-muted-foreground py-8 text-center text-sm">
                  No automation runs logged yet. Upload a document or click Export All Ready above.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-muted/50 text-muted-foreground border-b">
                        <th className="px-3 py-2 font-medium">Timestamp</th>
                        <th className="px-3 py-2 font-medium">Document</th>
                        <th className="px-3 py-2 font-medium">Course / Category</th>
                        <th className="px-3 py-2 font-medium">Destinations</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">Duration</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {runs.map((run) => (
                        <tr key={run.id} className="hover:bg-muted/20 align-top">
                          <td className="text-muted-foreground px-3 py-2.5 font-mono whitespace-nowrap">
                            {new Date(run.createdAt).toLocaleString()}
                            <div className="text-[10px] uppercase">{run.triggeredBy}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium">
                              {run.documentId ? (
                                <Link
                                  href={`/documents/${run.documentId}`}
                                  className="text-primary inline-flex items-center gap-1 hover:underline"
                                >
                                  {run.documentTitle}
                                  <ExternalLink className="size-3" />
                                </Link>
                              ) : (
                                run.documentTitle
                              )}
                            </div>
                            <div className="text-muted-foreground font-mono text-[11px]">
                              {run.filename} · {run.documentType}
                            </div>
                            {run.outputDir && (
                              <div className="text-muted-foreground mt-0.5 font-mono text-[10.5px]">
                                /outputs/{run.outputDir}/
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge variant="secondary" className="font-mono text-[11px]">
                              {run.category}
                            </Badge>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              <StatusPill status={run.localFilesStatus} label="Files" />
                              <StatusPill status={run.spreadsheetStatus} label="Sheet" />
                              <StatusPill status={run.googleSheetsStatus} label="GSheets" />
                            </div>
                            {run.errorMessage && (
                              <p className="text-destructive mt-1 text-[11px]">
                                {run.errorMessage}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusPill status={run.status} />
                          </td>
                          <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="text-muted-foreground size-3" />
                              {run.durationMs}ms
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
