import { AlertOctagon, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  QUALITY_RATING_DESCRIPTIONS,
  QUALITY_RATING_LABELS,
  type DocumentQualityRating,
} from "@/lib/document-quality";

export function QualityBadge({
  rating,
  className,
}: {
  rating: DocumentQualityRating | null | undefined;
  className?: string;
}) {
  if (!rating) {
    return (
      <Badge variant="outline" className={className}>
        Quality pending
      </Badge>
    );
  }

  const label = QUALITY_RATING_LABELS[rating];
  const title = QUALITY_RATING_DESCRIPTIONS[rating];

  if (rating === "READABLE") {
    return (
      <Badge variant="verified" title={title} className={className}>
        <CheckCircle2 aria-hidden="true" />
        <span>{label}</span>
      </Badge>
    );
  }

  if (rating === "PARTIALLY_READABLE") {
    return (
      <Badge variant="warning" title={title} className={className}>
        <AlertTriangle aria-hidden="true" />
        <span>{label}</span>
      </Badge>
    );
  }

  return (
    <Badge variant="destructive" title={title} className={className}>
      <AlertOctagon aria-hidden="true" />
      <span>{label}</span>
    </Badge>
  );
}
