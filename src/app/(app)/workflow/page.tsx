import type { Metadata } from "next";
import { requirePageUser } from "@/lib/auth-session";
import { getWorkflowTelemetry } from "@/lib/workflow/telemetry";
import { WorkflowLoader } from "@/components/workflow/workflow-loader";

export const metadata: Metadata = {
  title: "Workflow",
  description:
    "Interactive live pipeline diagram showing real throughput, latency, failure rates, and stage logs across all 9 StudyLens processing stages.",
};

export const dynamic = "force-dynamic";

export default async function WorkflowPage() {
  const user = await requirePageUser("/workflow");
  const snapshot = await getWorkflowTelemetry(undefined, user.id);
  return <WorkflowLoader initialSnapshot={snapshot} />;
}
