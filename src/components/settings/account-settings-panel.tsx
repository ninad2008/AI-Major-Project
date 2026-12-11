"use client";

import * as React from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  Loader2,
  LogOut,
  Save,
  Sliders,
  Trash2,
  User,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { AuthenticatedUser } from "@/lib/auth-session";
import type { AutomationSettingsDTO } from "@/lib/automation/types";

interface AccountSettingsPanelProps {
  initialUser: AuthenticatedUser;
  initialAutomation: AutomationSettingsDTO;
  documentCount: number;
  availableModels: Array<{ modelId: string; name: string }>;
}

const READING_LEVELS: Array<{
  id: "SIMPLE" | "STANDARD" | "DETAILED";
  label: string;
  desc: string;
}> = [
  { id: "SIMPLE", label: "Simple", desc: "First-year plain language & intuitive analogies" },
  { id: "STANDARD", label: "Standard", desc: "Balanced academic clarity with key terms" },
  { id: "DETAILED", label: "Detailed", desc: "Full technical depth, proofs & edge cases" },
];

export function AccountSettingsPanel({
  initialUser,
  initialAutomation,
  documentCount,
  availableModels,
}: AccountSettingsPanelProps) {
  const [name, setName] = React.useState(initialUser.name ?? "");
  const [preferredModel, setPreferredModel] = React.useState(initialUser.preferredModel);
  const [defaultReadingLevel, setDefaultReadingLevel] = React.useState<
    "SIMPLE" | "STANDARD" | "DETAILED"
  >(initialUser.defaultReadingLevel);
  const [savingPrefs, setSavingPrefs] = React.useState(false);

  const [automation, setAutomation] = React.useState(initialAutomation);
  const [savingAuto, setSavingAuto] = React.useState(false);

  const [docCount, setDocCount] = React.useState(documentCount);
  const [deleteDocsOpen, setDeleteDocsOpen] = React.useState(false);
  const [deletingDocs, setDeletingDocs] = React.useState(false);

  const [deleteAccountOpen, setDeleteAccountOpen] = React.useState(false);
  const [confirmText, setConfirmText] = React.useState("");
  const [deletingAccount, setDeletingAccount] = React.useState(false);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const res = await fetch("/api/account/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          preferredModel,
          defaultReadingLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to save preferences.");
      toast.success("Preferences updated");
    } catch (err) {
      toast.error("Could not save preferences", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setSavingPrefs(false);
    }
  };

  const toggleAutomationSetting = async (
    key: keyof Pick<
      AutomationSettingsDTO,
      | "enabled"
      | "autoCategoriseByCourse"
      | "saveLocalOutputs"
      | "updateMasterSpreadsheet"
      | "syncGoogleSheets"
    >,
    nextValue: boolean
  ) => {
    setSavingAuto(true);
    try {
      const res = await fetch("/api/automation/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: nextValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to update automation rule.");
      setAutomation(data.settings);
      toast.success("Automation preference saved");
    } catch (err) {
      toast.error("Update failed", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setSavingAuto(false);
    }
  };

  const handleDeleteMyDocuments = async () => {
    setDeletingDocs(true);
    try {
      const res = await fetch("/api/account/documents", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Could not delete documents.");
      setDocCount(0);
      setDeleteDocsOpen(false);
      toast.success(
        `Removed ${data.deletedDocuments ?? 0} document(s) and their stored files from disk.`
      );
    } catch (err) {
      toast.error("Deletion failed", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setDeletingDocs(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (confirmText.trim() !== "DELETE") return;
    setDeletingAccount(true);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Account deletion failed.");
      toast.success("Account permanently deleted.");
      await signOut({ callbackUrl: "/sign-in" });
    } catch (err) {
      toast.error("Account deletion failed", {
        description: err instanceof Error ? err.message : "Unknown error",
      });
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile, Default Model & Reading Level */}
        <Card>
          <CardHeader>
            <div className="text-primary mb-1 flex items-center gap-2">
              <User className="size-4" aria-hidden="true" />
              <span className="text-xs font-semibold tracking-wide uppercase">
                Account &amp; Study Defaults
              </span>
            </div>
            <CardTitle>Profile, Model &amp; Reading Level</CardTitle>
            <CardDescription>
              Personalize your default AI model and explanation depth across new documents.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSavePreferences} className="space-y-4">
              <div className="bg-muted/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{initialUser.email}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {initialUser.hasPassword && (
                      <Badge variant="outline">Email &amp; Password</Badge>
                    )}
                    {initialUser.providers.map((p) => (
                      <Badge key={p} variant="verified" className="capitalize">
                        {p} OAuth
                      </Badge>
                    ))}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void signOut({ callbackUrl: "/sign-in" })}
                >
                  <LogOut className="mr-1.5 size-3.5" />
                  Sign Out
                </Button>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pref-name" className="text-xs font-medium">
                  Display Name
                </label>
                <input
                  id="pref-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pref-model"
                  className="flex items-center gap-1.5 text-xs font-medium"
                >
                  <Sliders className="size-3.5" />
                  Preferred Default AI Model
                </label>
                <select
                  id="pref-model"
                  value={preferredModel}
                  onChange={(e) => setPreferredModel(e.target.value)}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 font-mono text-xs"
                >
                  {availableModels.map((m) => (
                    <option key={m.modelId} value={m.modelId}>
                      {m.name} ({m.modelId})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <span className="flex items-center gap-1.5 text-xs font-medium">
                  <BookOpen className="size-3.5" />
                  Default Reading Level
                </span>
                <div
                  role="radiogroup"
                  aria-label="Default reading level"
                  className="grid gap-2 sm:grid-cols-3"
                >
                  {READING_LEVELS.map((lvl) => {
                    const active = defaultReadingLevel === lvl.id;
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setDefaultReadingLevel(lvl.id)}
                        className={cn(
                          "rounded-lg border p-2.5 text-left transition-colors",
                          active
                            ? "border-primary bg-primary/10 text-foreground"
                            : "border-border hover:bg-muted/50"
                        )}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold">
                          {lvl.label}
                          {active && <CheckCircle2 className="text-primary size-3.5" />}
                        </div>
                        <p className="text-muted-foreground mt-0.5 text-[11px] leading-snug">
                          {lvl.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <Button type="submit" size="sm" disabled={savingPrefs}>
                {savingPrefs ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <Save className="mr-1.5 size-3.5" />
                )}
                Save Preferences
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Automation Preferences Quick Panel */}
        <Card>
          <CardHeader>
            <div className="text-primary mb-1 flex items-center gap-2">
              <Zap className="size-4" aria-hidden="true" />
              <span className="text-xs font-semibold tracking-wide uppercase">
                Automation Preferences
              </span>
            </div>
            <CardTitle>Post-Processing &amp; Export Rules</CardTitle>
            <CardDescription>Quick toggles synced with your Automation console.</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {(
              [
                {
                  key: "enabled",
                  label: "Auto-run after document processing",
                  desc: "Automatically export files and update spreadsheets when a job finishes.",
                },
                {
                  key: "autoCategoriseByCourse",
                  label: "Auto-categorise by course using AI",
                  desc: "Organise output folders by detected course code or subject.",
                },
                {
                  key: "saveLocalOutputs",
                  label: "Save organised /outputs folder",
                  desc: "Writes summary.md, extracted.json, and key_points.md per document.",
                },
                {
                  key: "updateMasterSpreadsheet",
                  label: "Update master XLSX + CSV spreadsheet",
                  desc: "Appends every processed document to master-index.xlsx and .csv.",
                },
                {
                  key: "syncGoogleSheets",
                  label: "Sync rows to Google Sheets",
                  desc: "Requires Google Sheets credentials configured in server .env.",
                },
              ] as const
            ).map((item) => {
              const checked = automation[item.key];
              return (
                <div
                  key={item.key}
                  className="flex items-start justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0"
                >
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold">{item.label}</p>
                    <p className="text-muted-foreground text-[11px]">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.label}
                    disabled={savingAuto}
                    onClick={() => void toggleAutomationSetting(item.key, !checked)}
                    className={cn(
                      "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-50",
                      checked ? "bg-primary" : "bg-muted-foreground/30"
                    )}
                  >
                    <span
                      className={cn(
                        "bg-background block size-4 rounded-full shadow-xs transition-transform",
                        checked ? "translate-x-4" : "translate-x-0"
                      )}
                    />
                  </button>
                </div>
              );
            })}

            <div className="pt-2">
              <Button variant="outline" size="sm" asChild>
                <Link href="/automation">Open Full Automation Console &amp; File Browser →</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Data Export, Delete My Documents & Delete Account */}
      <Card className="border-destructive/30">
        <CardHeader>
          <div className="text-destructive mb-1 flex items-center gap-2">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <span className="text-xs font-semibold tracking-wide uppercase">
              Data Control &amp; Account Deletion
            </span>
          </div>
          <CardTitle>Export Your Data, Wipe Documents, or Delete Account</CardTitle>
          <CardDescription>
            You have complete ownership over your academic files ({docCount} document
            {docCount === 1 ? "" : "s"} currently stored in your isolated workspace).
          </CardDescription>
        </CardHeader>

        <CardContent className="grid gap-4 md:grid-cols-3">
          <div className="bg-muted/35 flex flex-col justify-between gap-3 rounded-lg border p-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold">Export All My Data</p>
              <p className="text-muted-foreground text-xs">
                Download a complete ZIP archive containing your profile, CSV index, summaries,
                extracted JSON, and citations.
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <a href="/api/account/export">
                <Archive className="mr-1.5 size-3.5" />
                Download Data (ZIP)
              </a>
            </Button>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold">Delete My Documents</p>
              <p className="text-muted-foreground text-xs">
                Permanently remove all {docCount} uploaded file(s) from disk along with all parsed
                pages, jobs, and citations while keeping your account.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={docCount === 0}
              onClick={() => setDeleteDocsOpen(true)}
              className="border-amber-500/40 text-amber-800 hover:bg-amber-500/10 dark:text-amber-300"
            >
              <Trash2 className="mr-1.5 size-3.5" />
              Delete My Documents ({docCount})
            </Button>
          </div>

          <div className="border-destructive/30 bg-destructive/5 flex flex-col justify-between gap-3 rounded-lg border p-4">
            <div className="space-y-1">
              <p className="text-destructive text-sm font-semibold">Delete Account</p>
              <p className="text-muted-foreground text-xs">
                Permanently erase your user account, sessions, collections, uploaded files, and all
                associated database records.
              </p>
            </div>
            <Button variant="destructive" size="sm" onClick={() => setDeleteAccountOpen(true)}>
              <Trash2 className="mr-1.5 size-3.5" />
              Delete My Account
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Delete My Documents Dialog */}
      <Dialog open={deleteDocsOpen} onOpenChange={setDeleteDocsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete all {docCount} of your documents?</DialogTitle>
            <DialogDescription>
              This permanently removes every uploaded file from local disk storage and deletes all
              your Document, SourceUnit, ProcessingJob, Citation, and AutomationRun records from
              SQLite. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={deletingDocs}
              onClick={() => setDeleteDocsOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deletingDocs}
              onClick={() => void handleDeleteMyDocuments()}
            >
              {deletingDocs ? "Deleting…" : "Yes, Delete All My Documents"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Account Dialog */}
      <Dialog open={deleteAccountOpen} onOpenChange={setDeleteAccountOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Permanently delete your StudyLens account?</DialogTitle>
            <DialogDescription>
              All your documents, uploaded files on disk, course collections, prompt runs, and
              account credentials will be permanently deleted. Type{" "}
              <strong className="text-foreground font-mono">DELETE</strong> below to confirm.
            </DialogDescription>
          </DialogHeader>

          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="Type DELETE to confirm"
            aria-label="Type DELETE to confirm account deletion"
            className="border-input bg-background w-full rounded-md border px-3 py-2 font-mono text-sm"
          />

          <DialogFooter>
            <Button
              variant="outline"
              disabled={deletingAccount}
              onClick={() => {
                setDeleteAccountOpen(false);
                setConfirmText("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deletingAccount || confirmText.trim() !== "DELETE"}
              onClick={() => void handleDeleteAccount()}
            >
              {deletingAccount ? "Deleting Account…" : "Permanently Delete Account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
