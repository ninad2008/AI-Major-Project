import * as React from "react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "border-border bg-card/60 flex flex-col items-center justify-center rounded-xl border border-dashed text-center",
        compact ? "px-6 py-8" : "px-6 py-14",
        className
      )}
    >
      <div
        aria-hidden="true"
        className="border-border bg-muted text-primary mb-4 flex size-12 items-center justify-center rounded-xl border shadow-2xs"
      >
        {icon}
      </div>
      <h3 className="text-foreground font-serif text-lg font-semibold tracking-tight">{title}</h3>
      <p className="text-muted-foreground mt-1.5 max-w-md text-sm leading-relaxed">{description}</p>
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
