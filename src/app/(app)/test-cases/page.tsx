import type { Metadata } from "next";
import { isAiMockMode } from "@/lib/env";
import { listTestCases } from "@/lib/test-cases/runner";
import { TestCasesDashboard } from "@/components/test-cases/test-cases-dashboard";

export const metadata: Metadata = {
  title: "Test Cases",
  description:
    "Run StudyLens against 5 bundled academic test scenarios with ground-truth fact checks, accuracy scores, and hallucination detection.",
};

export const dynamic = "force-dynamic";

export default async function TestCasesPage() {
  const [testCases, mockMode] = await Promise.all([
    listTestCases(),
    Promise.resolve(isAiMockMode()),
  ]);

  return <TestCasesDashboard initialTestCases={testCases} isMockMode={mockMode} />;
}
