import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, AlertCircle, Shield, Database, Palette, Lock } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { getServerEnv, isGeminiConfigured, isGoogleAuthConfigured } from "@/lib/env";
import { requirePageUser } from "@/lib/auth-session";
import { listAssistantProfiles } from "@/lib/prompt-lab/assistants";
import { getOrCreateAutomationSettings } from "@/lib/automation/engine";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { AssistantProfilesPanel } from "@/components/settings/assistant-profiles-panel";
import { AccountSettingsPanel } from "@/components/settings/account-settings-panel";
import { PrivacyNoticeCard } from "@/components/settings/privacy-notice-card";

export const metadata: Metadata = {
  title: "Settings",
};

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requirePageUser("/settings");

  const [env, assistantProfiles, automationSettings, documentCount] = await Promise.all([
    Promise.resolve(getServerEnv()),
    listAssistantProfiles(),
    getOrCreateAutomationSettings(),
    prisma.document.count({ where: { userId: user.id } }),
  ]);

  const geminiReady = isGeminiConfigured();
  const googleAuthReady = isGoogleAuthConfigured();

  return (
    <div className="space-y-8">
      <section className="border-border space-y-2 border-b pb-6">
        <Badge variant="subtle">Account, Security &amp; Preferences</Badge>
        <h1 className="type-h1">Settings</h1>
        <p className="type-body text-muted-foreground max-w-2xl">
          Manage your default model and reading level, configure automation rules, export or delete
          your documents, and review server-side security protections.
        </p>
      </section>

      <AccountSettingsPanel
        initialUser={user}
        initialAutomation={automationSettings}
        documentCount={documentCount}
        availableModels={assistantProfiles.map((p) => ({ modelId: p.modelId, name: p.name }))}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="text-primary mb-1 flex items-center gap-2">
              <Shield className="size-4" aria-hidden="true" />
              <span className="text-xs font-semibold tracking-wide uppercase">
                AI &amp; Server Security
              </span>
            </div>
            <CardTitle>Runtime &amp; Hardening Controls</CardTitle>
            <CardDescription>
              Secrets stay exclusively in server <code className="font-mono">.env</code> and are
              never sent to the browser.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-border/70 divide-y text-sm">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">GEMINI_API_KEY</dt>
                <dd>
                  {geminiReady ? (
                    <Badge variant="verified">
                      <CheckCircle2 aria-hidden="true" />
                      Configured (Hidden)
                    </Badge>
                  ) : (
                    <Badge variant="warning">
                      <AlertCircle aria-hidden="true" />
                      Missing in .env
                    </Badge>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">Google OAuth (Auth.js)</dt>
                <dd>
                  {googleAuthReady ? (
                    <Badge variant="verified">Enabled</Badge>
                  ) : (
                    <Badge variant="outline">Email Auth Active (Google optional)</Badge>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">AI Execution Mode</dt>
                <dd>
                  {env.AI_MOCK_MODE ? (
                    <Badge variant="subtle">Offline Mock Mode</Badge>
                  ) : (
                    <Badge variant="outline">Live Gemini API</Badge>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">Security Protections</dt>
                <dd className="flex flex-wrap justify-end gap-1">
                  <Badge variant="verified" className="text-[10px]">
                    <Lock className="size-3" /> CSRF
                  </Badge>
                  <Badge variant="verified" className="text-[10px]">
                    Rate Limits
                  </Badge>
                  <Badge variant="verified" className="text-[10px]">
                    CSP Headers
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">Max Upload &amp; Sanitisation</dt>
                <dd className="font-mono text-xs">
                  {env.MAX_UPLOAD_SIZE_MB} MB · Magic Bytes + Filename Sanitised
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="text-primary mb-1 flex items-center gap-2">
              <Database className="size-4" aria-hidden="true" />
              <span className="text-xs font-semibold tracking-wide uppercase">
                Storage &amp; Appearance
              </span>
            </div>
            <CardTitle>Local Persistence &amp; Theme</CardTitle>
            <CardDescription>
              Database status, file storage paths, and reading theme controls.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <dl className="divide-border/70 divide-y text-sm">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">Database Engine</dt>
                <dd>
                  <Badge variant="verified">SQLite (Prisma · Per-User Isolated)</Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">Upload Storage Directory</dt>
                <dd className="font-mono text-xs">{env.UPLOAD_STORAGE_DIR}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">Automation Outputs Dir</dt>
                <dd className="font-mono text-xs">{env.OUTPUTS_STORAGE_DIR}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-muted-foreground">Color Theme</dt>
                <dd>
                  <ThemeToggle />
                </dd>
              </div>
            </dl>

            <div className="border-border/70 flex flex-wrap items-center gap-2 border-t pt-4">
              <Button variant="outline" size="sm" asChild>
                <Link href="/design-preview">
                  <Palette className="size-3.5" aria-hidden="true" />
                  Inspect Design System
                </Link>
              </Button>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/api/health" target="_blank" rel="noopener noreferrer">
                  View /api/health JSON
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <AssistantProfilesPanel initialProfiles={assistantProfiles} />

      <PrivacyNoticeCard />
    </div>
  );
}
