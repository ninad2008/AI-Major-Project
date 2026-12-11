import Link from "next/link";
import { BookOpenCheck } from "lucide-react";

export function MarketingFooter() {
  return (
    <footer className="border-border bg-card/60 border-t">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3 sm:col-span-2 lg:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg"
              >
                <BookOpenCheck className="size-4" />
              </span>
              <span className="font-serif text-lg font-semibold tracking-tight">StudyLens</span>
            </Link>
            <p className="text-muted-foreground max-w-xs text-sm leading-relaxed">
              A calm, multimodal academic assistant built so students can simplify dense readings
              and verify every extracted claim against the original source.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-foreground text-xs font-semibold tracking-wider uppercase">
              Product
            </h2>
            <ul className="text-muted-foreground space-y-2 text-sm">
              <li>
                <Link href="/#how-it-works" className="hover:text-foreground transition-colors">
                  How It Works
                </Link>
              </li>
              <li>
                <Link href="/#formats" className="hover:text-foreground transition-colors">
                  Supported Formats
                </Link>
              </li>
              <li>
                <Link href="/#features" className="hover:text-foreground transition-colors">
                  Features
                </Link>
              </li>
              <li>
                <Link href="/#faq" className="hover:text-foreground transition-colors">
                  FAQ
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="text-foreground text-xs font-semibold tracking-wider uppercase">
              Workspace
            </h2>
            <ul className="text-muted-foreground space-y-2 text-sm">
              <li>
                <Link href="/dashboard" className="hover:text-foreground transition-colors">
                  Dashboard
                </Link>
              </li>
              <li>
                <Link href="/documents/new" className="hover:text-foreground transition-colors">
                  New Document
                </Link>
              </li>
              <li>
                <Link href="/library" className="hover:text-foreground transition-colors">
                  Document Library
                </Link>
              </li>
              <li>
                <Link href="/prompt-lab" className="hover:text-foreground transition-colors">
                  Prompt Lab
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="text-foreground text-xs font-semibold tracking-wider uppercase">
              Resources
            </h2>
            <ul className="text-muted-foreground space-y-2 text-sm">
              <li>
                <Link href="/privacy" className="hover:text-foreground transition-colors">
                  Privacy &amp; Document Handling
                </Link>
              </li>
              <li>
                <Link href="/sign-in" className="hover:text-foreground transition-colors">
                  Sign In / Create Account
                </Link>
              </li>
              <li>
                <Link href="/design-preview" className="hover:text-foreground transition-colors">
                  Design System Preview
                </Link>
              </li>
              <li>
                <Link href="/workflow" className="hover:text-foreground transition-colors">
                  Study Workflows
                </Link>
              </li>
              <li>
                <Link href="/settings" className="hover:text-foreground transition-colors">
                  Workspace Settings
                </Link>
              </li>
              <li>
                <Link
                  href="/api/health"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-foreground transition-colors"
                >
                  System Health API
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-border/80 text-muted-foreground mt-10 flex flex-col items-start justify-between gap-3 border-t pt-6 text-xs sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} StudyLens. Built for rigorous student study.</p>
          <p>Server-side Gemini Multimodal API · Local SQLite · WCAG AA Accessible</p>
        </div>
      </div>
    </footer>
  );
}
