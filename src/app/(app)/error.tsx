"use client";

import * as React from "react";
import { ErrorState } from "@/components/layout/error-state";

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    void fetch("/api/monitoring/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: error?.name || "WorkspaceError",
        message: error?.message || "Unexpected workspace error",
        digest: error?.digest,
        route: typeof window !== "undefined" ? window.location.pathname : undefined,
        boundary: "workspace",
      }),
    }).catch(() => {
      // Best-effort client telemetry
    });
  }, [error]);

  return (
    <div className="py-12">
      <ErrorState
        title="Something went wrong loading this view"
        description={
          error?.message ||
          "An unexpected error occurred while loading your study workspace. Please try again."
        }
        onRetry={reset}
      />
    </div>
  );
}
