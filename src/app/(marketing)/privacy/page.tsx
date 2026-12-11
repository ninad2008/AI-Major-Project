import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrivacyNoticeCard } from "@/components/settings/privacy-notice-card";

export const metadata: Metadata = {
  title: "Privacy & Document Handling",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            Privacy &amp; Security Notice
          </h1>
          <p className="text-muted-foreground text-sm">
            Clear, student-first guarantees about your academic documents and personal data.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/">
            <ArrowLeft className="mr-1.5 size-3.5" />
            Back Home
          </Link>
        </Button>
      </div>

      <PrivacyNoticeCard />
    </div>
  );
}
