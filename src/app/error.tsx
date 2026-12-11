"use client";

import * as React from "react";
import { ErrorState } from "@/components/layout/error-state";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[APP_ERROR_BOUNDARY]", error);
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl py-12">
      <ErrorState
        title="We couldn't load this page"
        description={
          error.message || "An unexpected error occurred while rendering this view. Please retry."
        }
        onRetry={reset}
        retryLabel="Reload view"
      />
    </div>
  );
}
