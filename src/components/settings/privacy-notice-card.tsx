import * as React from "react";
import { Database, EyeOff, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PrivacyNoticeCard() {
  return (
    <Card>
      <CardHeader>
        <div className="text-primary mb-1 flex items-center gap-2">
          <ShieldCheck className="size-4" aria-hidden="true" />
          <span className="text-xs font-semibold tracking-wide uppercase">
            Privacy &amp; Document Handling Notice
          </span>
        </div>
        <CardTitle>How StudyLens Handles Your Documents</CardTitle>
        <CardDescription>
          Plain-language transparency on storage, AI processing, isolation, and deletion.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <div className="bg-muted/35 space-y-1.5 rounded-lg border p-3.5 text-xs">
          <p className="flex items-center gap-1.5 font-semibold">
            <Database className="text-primary size-3.5" aria-hidden="true" />
            1. Local Server Storage &amp; Per-User Isolation
          </p>
          <p className="text-muted-foreground leading-relaxed">
            Uploaded PDFs, Word docs, slides, and images are stored in your local workspace storage
            directory and linked strictly to your signed-in account ID. Other users cannot view,
            search, or download your files.
          </p>
        </div>

        <div className="bg-muted/35 space-y-1.5 rounded-lg border p-3.5 text-xs">
          <p className="flex items-center gap-1.5 font-semibold">
            <Lock className="text-primary size-3.5" aria-hidden="true" />
            2. AI API Transmission
          </p>
          <p className="text-muted-foreground leading-relaxed">
            When live AI mode is active, parsed text (or visual pages for scanned PDFs and images)
            is sent server-side to your configured Gemini/provider API solely to generate summaries,
            OCR transcripts, and citations. API keys never leave the server.
          </p>
        </div>

        <div className="bg-muted/35 space-y-1.5 rounded-lg border p-3.5 text-xs">
          <p className="flex items-center gap-1.5 font-semibold">
            <EyeOff className="text-primary size-3.5" aria-hidden="true" />
            3. Zero Fabrication &amp; No Hidden Sharing
          </p>
          <p className="text-muted-foreground leading-relaxed">
            StudyLens instructs models never to invent missing facts and marks blurred or illegible
            scans as unclear. Your documents are never shared with third-party advertisers or
            external analytics trackers.
          </p>
        </div>

        <div className="bg-muted/35 space-y-1.5 rounded-lg border p-3.5 text-xs">
          <p className="flex items-center gap-1.5 font-semibold">
            <Trash2 className="text-primary size-3.5" aria-hidden="true" />
            4. Full Portability &amp; Instant Deletion
          </p>
          <p className="text-muted-foreground leading-relaxed">
            At any time in Settings, you can export all your documents, summaries, and citations as
            a ZIP archive, wipe all your documents (files + DB records), or permanently delete your
            entire account.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
