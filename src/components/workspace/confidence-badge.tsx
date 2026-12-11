import { AlertCircle, AlertTriangle, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  CONFIDENCE_TIER_LABELS,
  scoreToConfidenceTier,
  type ConfidenceTier,
} from "@/lib/verification";

export function ConfidenceBadge({
  score,
  tier: explicitTier,
  showPercent = true,
  className,
}: {
  score: number;
  tier?: ConfidenceTier;
  showPercent?: boolean;
  className?: string;
}) {
  const tier = explicitTier ?? scoreToConfidenceTier(score);
  const label = CONFIDENCE_TIER_LABELS[tier];
  const pct = Math.round(Math.max(0, Math.min(1, score)) * 100);

  if (tier === "HIGH") {
    return (
      <Badge variant="verified" className={className} title={`High confidence (${pct}%)`}>
        <ShieldCheck aria-hidden="true" />
        <span>{showPercent ? `${label} · ${pct}%` : label}</span>
      </Badge>
    );
  }

  if (tier === "MEDIUM") {
    return (
      <Badge
        variant="warning"
        className={className}
        title={`Medium confidence (${pct}%) — worth verifying against source`}
      >
        <AlertTriangle aria-hidden="true" />
        <span>{showPercent ? `${label} · ${pct}%` : label}</span>
      </Badge>
    );
  }

  return (
    <Badge
      variant="destructive"
      className={className}
      title={`Low confidence (${pct}%) — review carefully against source`}
    >
      <AlertCircle aria-hidden="true" />
      <span>{showPercent ? `${label} · ${pct}%` : label}</span>
    </Badge>
  );
}
