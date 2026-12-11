"use client";

import * as React from "react";
import { CheckCircle2, HelpCircle, Loader2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ItemVerificationStatus } from "@/lib/verification";

const OPTIONS: {
  value: Exclude<ItemVerificationStatus, "UNREVIEWED">;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}[] = [
  {
    value: "VERIFIED",
    label: "Verified",
    shortLabel: "Verified",
    icon: CheckCircle2,
    activeClass:
      "border-verified/40 bg-verified-subtle text-verified-subtle-foreground font-semibold",
  },
  {
    value: "NEEDS_REVIEW",
    label: "Needs review",
    shortLabel: "Needs review",
    icon: HelpCircle,
    activeClass: "border-warning/40 bg-warning-subtle text-warning-subtle-foreground font-semibold",
  },
  {
    value: "INCORRECT",
    label: "Incorrect",
    shortLabel: "Incorrect",
    icon: XCircle,
    activeClass:
      "border-destructive/40 bg-destructive-subtle text-destructive-subtle-foreground font-semibold",
  },
];

export function VerificationControl({
  itemLabel,
  status,
  saving = false,
  compact = false,
  onChange,
}: {
  itemLabel: string;
  status: ItemVerificationStatus;
  saving?: boolean;
  compact?: boolean;
  onChange: (nextStatus: ItemVerificationStatus) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={`Verification status for ${itemLabel}`}
      className="inline-flex flex-wrap items-center gap-1"
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const isSelected = status === opt.value;

        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={saving}
            onClick={() => onChange(isSelected ? "UNREVIEWED" : opt.value)}
            title={isSelected ? `Marked as ${opt.label} (click to clear)` : `Mark as ${opt.label}`}
            className={cn(
              "focus-visible:outline-ring inline-flex cursor-pointer items-center gap-1 rounded-md border transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-60",
              compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
              isSelected
                ? opt.activeClass
                : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            {saving && isSelected ? (
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            ) : (
              <Icon className="size-3 shrink-0" aria-hidden="true" />
            )}
            <span>{compact ? opt.shortLabel : opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
