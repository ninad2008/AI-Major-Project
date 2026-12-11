import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/layout/empty-state";

export interface WorkspaceStubPageProps {
  badge: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  plannedCapabilities: {
    title: string;
    detail: string;
  }[];
  primaryAction?: {
    label: string;
    href: string;
  };
}

export function WorkspaceStubPage({
  badge,
  title,
  description,
  icon,
  emptyTitle,
  emptyDescription,
  plannedCapabilities,
  primaryAction,
}: WorkspaceStubPageProps) {
  return (
    <div className="space-y-8">
      <section className="border-border space-y-2 border-b pb-6">
        <Badge variant="subtle">{badge}</Badge>
        <h1 className="type-h1">{title}</h1>
        <p className="type-body text-muted-foreground max-w-2xl">{description}</p>
      </section>

      <EmptyState
        icon={icon}
        title={emptyTitle}
        description={emptyDescription}
        action={
          primaryAction ? (
            <Button asChild size="sm">
              <Link href={primaryAction.href}>
                {primaryAction.label}
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          ) : undefined
        }
        secondaryAction={
          <Button asChild size="sm" variant="outline">
            <Link href="/dashboard">Back to Dashboard</Link>
          </Button>
        }
      />

      <section aria-labelledby="capabilities-heading" className="space-y-4">
        <h2 id="capabilities-heading" className="type-h3 text-foreground">
          Planned Capabilities for This Workspace Module
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {plannedCapabilities.map((item) => (
            <Card key={item.title} className="h-full">
              <CardHeader>
                <CardTitle className="flex items-start gap-2 text-base">
                  <CheckCircle2
                    className="text-primary mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{item.title}</span>
                </CardTitle>
                <CardDescription>{item.detail}</CardDescription>
              </CardHeader>
              <CardContent className="pt-0" />
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
