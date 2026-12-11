"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { WorkflowSnapshotDTO } from "@/lib/workflow/types";

const LazyWorkflowCanvas = dynamic(
  () => import("@/components/workflow/workflow-canvas").then((m) => m.WorkflowCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-5" role="status" aria-label="Loading workflow diagram">
        <div className="flex items-center justify-between">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-9 w-56" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-[540px] w-full rounded-xl" />
      </div>
    ),
  }
);

export function WorkflowLoader({ initialSnapshot }: { initialSnapshot: WorkflowSnapshotDTO }) {
  return <LazyWorkflowCanvas initialSnapshot={initialSnapshot} />;
}
