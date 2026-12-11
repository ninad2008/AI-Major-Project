"use client";

import * as React from "react";

export default function GlobalError({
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
        name: error?.name || "GlobalError",
        message: error?.message || "Unhandled root application error",
        digest: error?.digest,
        route: typeof window !== "undefined" ? window.location.pathname : undefined,
        boundary: "global",
      }),
    }).catch(() => {
      // Best-effort client telemetry
    });
  }, [error]);

  return (
    <html lang="en">
      <body className="bg-[#FAF9F6] text-[#1A2023] antialiased">
        <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 text-center">
          <p className="text-xs font-semibold tracking-widest text-[#2B5B6C] uppercase">
            StudyLens
          </p>
          <h1 className="mt-2 text-2xl font-semibold">Something went wrong</h1>
          <p className="mt-3 text-sm text-[#556066]">
            {error?.message || "An unexpected application error occurred."}
          </p>
          {error?.digest ? (
            <p className="mt-2 font-mono text-xs text-[#6B767C]">Error ID: {error.digest}</p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            className="mt-6 rounded-lg bg-[#2B5B6C] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
