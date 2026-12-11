"use client";

import * as React from "react";
import { Activity, AlertCircle, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface HealthPayload {
  status: "healthy" | "degraded";
  database: string;
  geminiConfigured: boolean;
  geminiModel: string;
  mockMode: boolean;
  maxUploadSizeMb: number;
  ai: {
    ok: boolean;
    mode: "live" | "mock";
    configured: boolean;
    model: string;
    latencyMs: number;
    message: string;
    errorCode?: string;
    checkedAt: string;
    timeoutMs: number;
    maxRetries: number;
    recentCallCount: number;
  };
  counts: {
    documents: number;
    collections: number;
  };
  timestamp: string;
}

export function SystemStatusDialog({ compact = false }: { compact?: boolean }) {
  const [statusOpen, setStatusOpen] = React.useState(false);
  const [health, setHealth] = React.useState<HealthPayload | null>(null);
  const [loadingHealth, setLoadingHealth] = React.useState(false);
  const [healthError, setHealthError] = React.useState<string | null>(null);

  const loadHealth = React.useCallback(async (forceRefresh = false) => {
    setLoadingHealth(true);
    setHealthError(null);
    try {
      const url = forceRefresh ? "/api/health?refresh=true" : "/api/health";
      const response = await fetch(url, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok || !body?.data) {
        throw new Error(body?.error?.message ?? "Unable to reach health endpoint.");
      }
      setHealth(body.data);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Health check failed.";
      setHealthError(message);
      toast.error("System status check failed", { description: message });
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  const handleOpenChange = React.useCallback(
    (open: boolean) => {
      setStatusOpen(open);
      if (open) {
        void loadHealth(false);
      }
    },
    [loadHealth]
  );

  return (
    <Dialog open={statusOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {compact ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Check system status"
            className="text-muted-foreground hover:text-foreground"
          >
            <Activity className="text-primary size-4" aria-hidden="true" />
          </Button>
        ) : (
          <Button variant="ghost" size="sm" className="text-muted-foreground gap-1.5">
            <Activity className="text-primary size-4" aria-hidden="true" />
            <span className="hidden md:inline">Status</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>System Health &amp; AI Connection</DialogTitle>
          <DialogDescription>
            Live server-side check against SQLite and the Gemini multimodal AI service. API keys
            never leave the server.
          </DialogDescription>
        </DialogHeader>

        {loadingHealth && (
          <div className="text-muted-foreground flex items-center gap-2 py-4 text-sm">
            <Loader2 className="text-primary size-4 animate-spin" aria-hidden="true" />
            <span>Checking SQLite database and Gemini AI connectivity…</span>
          </div>
        )}

        {!loadingHealth && healthError && (
          <div
            role="alert"
            className="border-destructive/25 bg-destructive-subtle text-destructive-subtle-foreground rounded-lg border p-3 text-sm"
          >
            {healthError}
          </div>
        )}

        {!loadingHealth && health && (
          <div className="space-y-3">
            <dl className="border-border bg-muted/50 grid gap-3 rounded-lg border p-4 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">SQLite Database</dt>
                <dd>
                  <Badge variant="verified">
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    Connected
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">AI Connection</dt>
                <dd>
                  {health.ai.mode === "mock" ? (
                    <Badge variant="subtle">
                      <Sparkles className="size-3" aria-hidden="true" />
                      Mock Mode ({health.ai.latencyMs}ms)
                    </Badge>
                  ) : health.ai.ok ? (
                    <Badge variant="verified">
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                      Connected ({health.ai.latencyMs}ms)
                    </Badge>
                  ) : (
                    <Badge variant="warning">
                      <AlertCircle className="size-3" aria-hidden="true" />
                      {health.ai.errorCode ?? "Unavailable"}
                    </Badge>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Model &amp; Resilience</dt>
                <dd className="font-mono text-xs">
                  {health.ai.model} · {health.ai.maxRetries} retries
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted-foreground">Stored Records</dt>
                <dd className="font-mono text-xs">
                  {health.counts.documents} docs · {health.counts.collections} collections
                </dd>
              </div>
            </dl>

            <p className="border-border/70 bg-card text-muted-foreground rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed">
              {health.ai.message}
            </p>
          </div>
        )}

        <div className="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadHealth(true)}
            isLoading={loadingHealth}
          >
            Re-test Connection
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
