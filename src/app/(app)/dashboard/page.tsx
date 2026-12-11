import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Database,
  ExternalLink,
  FilePlus2,
  FlaskConical,
  GitBranch,
  Library,
  ShieldCheck,
  Zap,
} from "lucide-react";

import { isAiMockMode, isGeminiConfigured } from "@/lib/env";
import { requirePageUser } from "@/lib/auth-session";
import { getDashboardSummary } from "@/lib/library/query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/layout/empty-state";
import { QualityBadge } from "@/components/workspace/quality-badge";
import { QuickUploadCard } from "@/components/dashboard/quick-upload-card";

export const metadata: Metadata = {
  title: "Dashboard",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requirePageUser("/dashboard");
  const [summary, geminiReady, mockMode] = await Promise.all([
    getDashboardSummary(undefined, user.id),
    Promise.resolve(isGeminiConfigured()),
    Promise.resolve(isAiMockMode()),
  ]);

  const { stats, recentDocuments, reviewItems, collections } = summary;
  const verifiedPct =
    stats.totalCitations > 0
      ? Math.round((stats.verifiedCitations / stats.totalCitations) * 100)
      : 0;

  return (
    <div className="space-y-7">
      {/* Header */}
      <section className="border-border flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="verified">
              <Database className="size-3" aria-hidden="true" />
              SQLite Connected
            </Badge>
            {mockMode ? (
              <Badge variant="outline" className="font-mono text-[11px]">
                Offline Mock Mode
              </Badge>
            ) : geminiReady ? (
              <Badge variant="verified">
                <CheckCircle2 className="size-3" aria-hidden="true" />
                Gemini Server Ready
              </Badge>
            ) : (
              <Badge variant="warning">
                <AlertCircle className="size-3" aria-hidden="true" />
                GEMINI_API_KEY not configured
              </Badge>
            )}
          </div>
          <h1 className="type-h1">Study Workspace Dashboard</h1>
          <p className="type-body text-muted-foreground max-w-2xl">
            Monitor document processing throughput, resolve low-confidence or flagged citations, and
            jump straight into any course reading with{" "}
            <kbd className="bg-muted rounded border px-1.5 py-0.5 font-mono text-[11px]">⌘K</kbd>.
          </p>
        </div>

        <Button asChild>
          <Link href="/documents/new">
            <FilePlus2 className="size-4" aria-hidden="true" />
            New Document
          </Link>
        </Button>
      </section>

      {/* Quick Upload Dropzone */}
      <QuickUploadCard collections={collections} />

      {/* Processing Stats Strip */}
      <section aria-labelledby="stats-heading" className="space-y-3">
        <h2 id="stats-heading" className="sr-only">
          Processing and verification statistics
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-muted-foreground text-xs font-medium">Documents Processed</p>
                <BookOpen className="text-primary size-4" aria-hidden="true" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-semibold">{stats.totalDocuments}</p>
              <p className="text-muted-foreground mt-1 text-xs">
                {stats.readyDocuments} ready · {stats.processingDocuments} active ·{" "}
                {stats.failedDocuments} failed
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-muted-foreground text-xs font-medium">
                  Pipeline Routing &amp; Speed
                </p>
                <Activity className="text-primary size-4" aria-hidden="true" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-semibold">
                {stats.avgProcessingMs !== null ? `${stats.avgProcessingMs}ms` : "—"}
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                {stats.textRoutedCount} text path · {stats.visionRoutedCount} vision OCR
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-muted-foreground text-xs font-medium">Citation Verification</p>
                <ShieldCheck
                  className="size-4 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-semibold">
                {stats.verifiedCitations}{" "}
                <span className="text-muted-foreground text-sm font-normal">
                  / {stats.totalCitations}
                </span>
              </p>
              <div className="bg-muted mt-2 h-1.5 w-full overflow-hidden rounded-full">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-500"
                  style={{ width: `${verifiedPct}%` }}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-muted-foreground text-xs font-medium">Needs Review / Exports</p>
                <AlertTriangle
                  className="size-4 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-semibold">{stats.needsReviewCount}</p>
              <p className="text-muted-foreground mt-1 text-xs">
                {stats.automationExports} automated archive exports
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Main Split: Recent Documents + Items Needing Review */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recent Documents */}
        <section aria-labelledby="recent-heading" className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 id="recent-heading" className="type-h2">
              Recent Documents
            </h2>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/library">
                Open Library
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          {recentDocuments.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="size-6" />}
              title="No documents uploaded yet"
              description="Drop a file into Quick Upload above or open the Test Cases page to run StudyLens on 5 bundled academic sample files."
              action={
                <Button asChild size="sm">
                  <Link href="/documents/new">Upload New Document</Link>
                </Button>
              }
              secondaryAction={
                <Button asChild size="sm" variant="outline">
                  <Link href="/test-cases">Try Bundled Test Cases</Link>
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2">
              {recentDocuments.map((doc) => (
                <Link key={doc.id} href={`/documents/${doc.id}`} className="group block">
                  <Card className="group-hover:border-primary/45 h-full transition-colors">
                    <CardHeader className="space-y-1.5 pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="line-clamp-1 text-sm font-semibold">
                          {doc.title}
                        </CardTitle>
                        <Badge
                          variant={
                            doc.status === "FAILED"
                              ? "destructive"
                              : doc.requiresVisionOcr
                                ? "warning"
                                : "verified"
                          }
                          className="shrink-0 text-[10px]"
                        >
                          {doc.status === "FAILED"
                            ? "Failed"
                            : doc.requiresVisionOcr
                              ? "Vision"
                              : doc.status}
                        </Badge>
                      </div>
                      <CardDescription className="truncate font-mono text-[11px]">
                        {doc.originalFilename}
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-2.5 pt-0">
                      {doc.shortSummary && (
                        <p className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
                          {doc.shortSummary}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {doc.type}
                        </Badge>
                        <QualityBadge rating={doc.qualityRating} />
                        {doc.collection && (
                          <Badge variant="subtle" className="text-[10px]">
                            {doc.collection.name}
                          </Badge>
                        )}
                        {doc.totalCitations > 0 && (
                          <span className="text-muted-foreground font-mono text-[10px]">
                            {doc.verifiedCount}/{doc.totalCitations} verified
                          </span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Items Needing Review */}
        <section aria-labelledby="review-heading" className="space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 id="review-heading" className="type-h2">
              Items Needing Review
            </h2>
            <Badge variant="outline" className="font-mono text-xs">
              {reviewItems.length} item{reviewItems.length === 1 ? "" : "s"}
            </Badge>
          </div>

          <Card>
            <CardContent className="p-4">
              {reviewItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <ShieldCheck className="mb-2 size-7 text-emerald-600 dark:text-emerald-400" />
                  <p className="text-sm font-semibold">All caught up</p>
                  <p className="text-muted-foreground mt-1 max-w-xs text-xs">
                    No low-confidence citations, flagged discrepancies, or degraded documents
                    currently require manual review.
                  </p>
                </div>
              ) : (
                <div className="divide-y">
                  {reviewItems.map((item) => (
                    <div key={item.id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/documents/${item.documentId}`}
                          className="text-foreground hover:text-primary inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                        >
                          <span className="line-clamp-1">{item.documentTitle}</span>
                          <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                        </Link>
                        <Badge
                          variant={item.severity === "HIGH" ? "destructive" : "warning"}
                          className="shrink-0 text-[10px]"
                        >
                          {item.badgeLabel}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
                        {item.detail}
                      </p>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground font-mono">{item.location}</span>
                        <Link
                          href={`/documents/${item.documentId}`}
                          className="text-primary font-medium hover:underline"
                        >
                          Verify source →
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </section>
      </div>

      {/* Workspace Shortcuts */}
      <section aria-labelledby="modules-heading" className="space-y-3">
        <h2 id="modules-heading" className="type-h3">
          Workspace Tools
        </h2>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              href: "/library",
              icon: Library,
              title: "Library",
              desc: "Search summaries, filter & bulk export",
            },
            {
              href: "/prompt-lab",
              icon: FlaskConical,
              title: "Prompt Lab",
              desc: "3-column diff & model comparison",
            },
            {
              href: "/test-cases",
              icon: ClipboardCheck,
              title: "Test Cases",
              desc: "5 ground-truth accuracy benchmarks",
            },
            {
              href: "/workflow",
              icon: GitBranch,
              title: "Workflow",
              desc: "Live React Flow pipeline diagram",
            },
            {
              href: "/automation",
              icon: Zap,
              title: "Automation",
              desc: "Course folders, XLSX/CSV & ZIP",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className="group block">
                <Card className="group-hover:border-primary/40 h-full transition-colors">
                  <CardContent className="space-y-2 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="bg-primary-subtle text-primary-subtle-foreground flex size-8 items-center justify-center rounded-lg">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <ArrowRight className="text-muted-foreground group-hover:text-primary size-3.5 transition-transform group-hover:translate-x-0.5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">{item.title}</p>
                      <p className="text-muted-foreground text-xs">{item.desc}</p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
