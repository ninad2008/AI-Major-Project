import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors [&_svg]:size-3 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        subtle: "border-primary/20 bg-primary-subtle text-primary-subtle-foreground",
        secondary: "border-border bg-secondary text-secondary-foreground",
        outline: "border-border bg-transparent text-foreground",
        verified: "border-verified/25 bg-verified-subtle text-verified-subtle-foreground",
        warning: "border-warning/25 bg-warning-subtle text-warning-subtle-foreground",
        destructive:
          "border-destructive/25 bg-destructive-subtle text-destructive-subtle-foreground",
        citation:
          "rounded-md border-primary/25 bg-primary-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-primary-subtle-foreground hover:bg-primary/15",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
