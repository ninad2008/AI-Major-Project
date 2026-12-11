import Link from "next/link";
import { FileQuestion, ArrowLeft } from "lucide-react";
import { EmptyState } from "@/components/layout/empty-state";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl py-12">
      <EmptyState
        icon={<FileQuestion className="size-6" />}
        title="Page not found"
        description="The study resource or route you requested does not exist or may have been removed."
        action={
          <Button asChild>
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Return to Workspace
            </Link>
          </Button>
        }
      />
    </div>
  );
}
