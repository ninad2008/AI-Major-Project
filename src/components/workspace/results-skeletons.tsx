import { Skeleton } from "@/components/ui/skeleton";

export function InsightTabSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading study insights"
      className="border-border bg-card space-y-4 rounded-2xl border p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-64" />
        </div>
        <Skeleton className="h-8 w-24 rounded-md" />
      </div>

      <div className="space-y-3 pt-2">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="border-border/70 bg-muted/25 space-y-2 rounded-xl border p-4">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-5 w-20 rounded-md" />
            </div>
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-5/6" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SplitWorkspaceSkeleton() {
  return (
    <div role="status" aria-label="Loading document results workspace" className="space-y-5">
      {/* Top header skeleton */}
      <div className="border-border flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-5 w-28 rounded-full" />
          </div>
          <Skeleton className="h-8 w-72 sm:w-96" />
          <Skeleton className="h-3.5 w-56" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-28 rounded-md" />
          <Skeleton className="h-9 w-24 rounded-md" />
        </div>
      </div>

      {/* Split-pane skeleton */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* Left source viewer skeleton */}
        <div className="border-border bg-card flex min-h-[600px] flex-col overflow-hidden rounded-2xl border">
          <div className="border-border flex items-center justify-between border-b px-4 py-3">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-7 w-20 rounded-md" />
          </div>
          <div className="border-border bg-muted/40 flex items-center justify-between border-b px-3 py-2">
            <Skeleton className="h-7 w-32 rounded-md" />
            <Skeleton className="h-7 w-28 rounded-md" />
          </div>
          <div className="bg-muted/50 flex flex-1 items-center justify-center p-6">
            <Skeleton className="aspect-[8.5/11] w-full max-w-md rounded-lg" />
          </div>
        </div>

        {/* Right insights pane skeleton */}
        <div className="space-y-4">
          <div className="border-border bg-muted flex gap-2 overflow-hidden rounded-lg border p-1">
            <Skeleton className="h-8 w-24 rounded-md" />
            <Skeleton className="h-8 w-24 rounded-md" />
            <Skeleton className="h-8 w-36 rounded-md" />
            <Skeleton className="h-8 w-32 rounded-md" />
          </div>
          <InsightTabSkeleton rows={4} />
        </div>
      </div>
    </div>
  );
}
