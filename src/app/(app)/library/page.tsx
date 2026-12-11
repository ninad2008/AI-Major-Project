import type { Metadata } from "next";
import Link from "next/link";
import { FilePlus2 } from "lucide-react";

import { requirePageUser } from "@/lib/auth-session";
import { listLibraryDocuments } from "@/lib/library/query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LibraryWorkspace } from "@/components/library/library-workspace";

export const metadata: Metadata = {
  title: "Library",
  description:
    "Search across summaries and extracted data, filter by format/course/date/quality/tags, and run bulk exports or deletions.",
};

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const user = await requirePageUser("/library");
  const { documents, allTags, collections } = await listLibraryDocuments(
    { sort: "newest" },
    undefined,
    user.id
  );

  return (
    <div className="space-y-6">
      <section className="border-border flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Badge variant="subtle">
            {documents.length} Document{documents.length === 1 ? "" : "s"} · {collections.length}{" "}
            Course{collections.length === 1 ? "" : "s"}
          </Badge>
          <h1 className="type-h1">Academic Document Library</h1>
          <p className="type-body text-muted-foreground max-w-2xl">
            Search across titles, summaries, and extracted dates/formulas/deadlines, organise with
            custom tags, and bulk export or manage your study archive.
          </p>
        </div>

        <Button asChild>
          <Link href="/documents/new">
            <FilePlus2 className="size-4" aria-hidden="true" />
            New Document
          </Link>
        </Button>
      </section>

      <LibraryWorkspace
        initialDocuments={documents}
        initialAllTags={allTags}
        collections={collections}
      />
    </div>
  );
}
