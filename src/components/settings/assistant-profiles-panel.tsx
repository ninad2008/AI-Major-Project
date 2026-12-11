"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Cpu, FlaskConical, Plus, ScanEye, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

export interface SettingsAssistantProfile {
  id: string;
  name: string;
  provider: string;
  modelId: string;
  enabled: boolean;
  isBuiltIn: boolean;
  supportsVision: boolean;
  supportsJsonSchema: boolean;
  contextWindowLabel: string;
  strengths: string;
  limitations: string;
  apiKeyEnvVar: string;
  baseUrl: string | null;
  envKeyConfigured: boolean;
}

export function AssistantProfilesPanel({
  initialProfiles,
}: {
  initialProfiles: SettingsAssistantProfile[];
}) {
  const [profiles, setProfiles] = React.useState(initialProfiles);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [addOpen, setAddOpen] = React.useState(false);
  const [creating, setCreating] = React.useState(false);

  // Add form state
  const [name, setName] = React.useState("");
  const [provider, setProvider] = React.useState<"gemini" | "openai-compatible">("gemini");
  const [modelId, setModelId] = React.useState("");
  const [apiKeyEnvVar, setApiKeyEnvVar] = React.useState("GEMINI_API_KEY");
  const [baseUrl, setBaseUrl] = React.useState("");
  const [contextWindowLabel, setContextWindowLabel] = React.useState("128K tokens");
  const [supportsVision, setSupportsVision] = React.useState(true);
  const [strengths, setStrengths] = React.useState("");
  const [limitations, setLimitations] = React.useState("");

  const handleToggleEnabled = async (profile: SettingsAssistantProfile) => {
    setTogglingId(profile.id);
    try {
      const response = await fetch(`/api/assistants/${profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !profile.enabled }),
      });
      const body = await response.json();
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Could not update assistant.");
      }
      setProfiles((prev) =>
        prev.map((item) =>
          item.id === profile.id ? (body.data as SettingsAssistantProfile) : item
        )
      );
      toast.success(`${profile.name} ${!profile.enabled ? "enabled" : "disabled"} for comparisons`);
    } catch (err) {
      toast.error("Update failed", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (profile: SettingsAssistantProfile) => {
    setDeletingId(profile.id);
    try {
      const response = await fetch(`/api/assistants/${profile.id}`, { method: "DELETE" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not remove profile.");
      }
      setProfiles((prev) => prev.filter((item) => item.id !== profile.id));
      toast.success(`Removed "${profile.name}"`);
    } catch (err) {
      toast.error("Delete failed", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    try {
      const response = await fetch("/api/assistants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          provider,
          modelId,
          apiKeyEnvVar,
          baseUrl: provider === "openai-compatible" && baseUrl.trim() ? baseUrl.trim() : null,
          contextWindowLabel,
          supportsVision,
          supportsJsonSchema: true,
          strengths: strengths.trim() || "Configured custom model for academic comparison.",
          limitations: limitations.trim() || "Check latency and JSON adherence in Prompt Lab.",
          enabled: true,
        }),
      });
      const body = await response.json();
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Could not add assistant profile.");
      }
      setProfiles((prev) => [...prev, body.data as SettingsAssistantProfile]);
      setName("");
      setModelId("");
      setStrengths("");
      setLimitations("");
      setBaseUrl("");
      setAddOpen(false);
      toast.success(`Added "${body.data.name}"`);
    } catch (err) {
      toast.error("Could not add model", {
        description: err instanceof Error ? err.message : "Check fields and retry.",
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-primary flex items-center gap-2">
              <Cpu className="size-4" aria-hidden="true" />
              <span className="text-xs font-semibold tracking-wide uppercase">
                Multi-Model Comparison
              </span>
            </div>
            <CardTitle>AI Assistants &amp; Model Profiles</CardTitle>
            <CardDescription>
              Enable multiple models or add an OpenAI-compatible provider to benchmark them side by
              side in Prompt Lab. API keys stay strictly in server{" "}
              <code className="font-mono text-xs">.env</code> variables.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/prompt-lab">
                <FlaskConical className="size-3.5" aria-hidden="true" />
                Open Prompt Lab
              </Link>
            </Button>

            <Dialog open={addOpen} onOpenChange={setAddOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add Model
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg">
                <form onSubmit={handleCreate} className="space-y-4">
                  <DialogHeader>
                    <DialogTitle>Add AI Assistant Profile</DialogTitle>
                    <DialogDescription>
                      Reference a server environment variable name (e.g.,{" "}
                      <code className="font-mono text-xs">OPENAI_API_KEY</code>) — never paste raw
                      secrets into the browser.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor="asst-name" className="text-xs font-medium">
                        Display Name
                      </label>
                      <input
                        id="asst-name"
                        required
                        placeholder="e.g., GPT-4o Mini"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="asst-provider" className="text-xs font-medium">
                        Provider
                      </label>
                      <select
                        id="asst-provider"
                        value={provider}
                        onChange={(e) => {
                          const next = e.target.value as "gemini" | "openai-compatible";
                          setProvider(next);
                          setApiKeyEnvVar(next === "gemini" ? "GEMINI_API_KEY" : "OPENAI_API_KEY");
                        }}
                        className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                      >
                        <option value="gemini">Gemini</option>
                        <option value="openai-compatible">OpenAI-Compatible</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor="asst-model" className="text-xs font-medium">
                        Model ID
                      </label>
                      <input
                        id="asst-model"
                        required
                        placeholder={
                          provider === "gemini" ? "gemini-2.5-flash-lite" : "gpt-4o-mini"
                        }
                        value={modelId}
                        onChange={(e) => setModelId(e.target.value)}
                        className="border-input bg-background h-9 w-full rounded-md border px-3 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="asst-env" className="text-xs font-medium">
                        API Key Env Variable
                      </label>
                      <input
                        id="asst-env"
                        required
                        value={apiKeyEnvVar}
                        onChange={(e) => setApiKeyEnvVar(e.target.value.toUpperCase())}
                        className="border-input bg-background h-9 w-full rounded-md border px-3 font-mono text-xs"
                      />
                    </div>
                  </div>

                  {provider === "openai-compatible" && (
                    <div className="space-y-1">
                      <label htmlFor="asst-url" className="text-xs font-medium">
                        Base URL (Optional)
                      </label>
                      <input
                        id="asst-url"
                        type="url"
                        placeholder="https://api.openai.com/v1"
                        value={baseUrl}
                        onChange={(e) => setBaseUrl(e.target.value)}
                        className="border-input bg-background h-9 w-full rounded-md border px-3 font-mono text-xs"
                      />
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor="asst-ctx" className="text-xs font-medium">
                        Context Window
                      </label>
                      <input
                        id="asst-ctx"
                        value={contextWindowLabel}
                        onChange={(e) => setContextWindowLabel(e.target.value)}
                        className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                      />
                    </div>
                    <label className="mt-5 flex items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={supportsVision}
                        onChange={(e) => setSupportsVision(e.target.checked)}
                        className="accent-primary size-4"
                      />
                      Supports multimodal vision
                    </label>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="asst-strengths" className="text-xs font-medium">
                      Strengths
                    </label>
                    <input
                      id="asst-strengths"
                      required
                      placeholder="Fast structured extraction, strong STEM reasoning…"
                      value={strengths}
                      onChange={(e) => setStrengths(e.target.value)}
                      className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="asst-limits" className="text-xs font-medium">
                      Limitations
                    </label>
                    <input
                      id="asst-limits"
                      required
                      placeholder="Smaller context window or text-only…"
                      value={limitations}
                      onChange={(e) => setLimitations(e.target.value)}
                      className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                    />
                  </div>

                  <DialogFooter>
                    <DialogClose asChild>
                      <Button type="button" variant="outline">
                        Cancel
                      </Button>
                    </DialogClose>
                    <Button type="submit" isLoading={creating}>
                      Save Model Profile
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <div className="divide-border/70 border-border divide-y rounded-xl border">
          {profiles.map((profile) => (
            <div
              key={profile.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-foreground font-semibold">{profile.name}</span>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {profile.modelId}
                  </Badge>
                  {profile.supportsVision && (
                    <Badge variant="subtle">
                      <ScanEye aria-hidden="true" />
                      Vision
                    </Badge>
                  )}
                  {profile.envKeyConfigured ? (
                    <Badge variant="verified">
                      <CheckCircle2 aria-hidden="true" />
                      {profile.apiKeyEnvVar} ready
                    </Badge>
                  ) : (
                    <Badge variant="warning">
                      <AlertCircle aria-hidden="true" />
                      Set {profile.apiKeyEnvVar}
                    </Badge>
                  )}
                </div>
                <p className="text-muted-foreground text-xs">{profile.strengths}</p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={profile.enabled ? "subtle" : "outline"}
                  isLoading={togglingId === profile.id}
                  onClick={() => void handleToggleEnabled(profile)}
                >
                  {profile.enabled ? "Enabled" : "Enable"}
                </Button>
                {!profile.isBuiltIn && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive size-8"
                    isLoading={deletingId === profile.id}
                    aria-label={`Remove ${profile.name}`}
                    onClick={() => void handleDelete(profile)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
