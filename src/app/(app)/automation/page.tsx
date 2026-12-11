import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getGoogleSheetsConfigStatus } from "@/lib/env";
import { requirePageUser } from "@/lib/auth-session";
import { getOrCreateAutomationSettings, listAutomationRuns } from "@/lib/automation/engine";
import { listOutputFileTree } from "@/lib/automation/outputs-fs";
import { AutomationConsole } from "@/components/automation/automation-console";

export const metadata: Metadata = {
  title: "Automation",
  description:
    "Configure automatic course folder exports, master XLSX/CSV spreadsheets, optional Google Sheets sync, and browse generated outputs.",
};

export const dynamic = "force-dynamic";

export default async function AutomationPage() {
  const user = await requirePageUser("/automation");
  const [settings, runs, fileTree, readyDocuments] = await Promise.all([
    getOrCreateAutomationSettings(),
    listAutomationRuns(50, undefined, user.id),
    listOutputFileTree(),
    prisma.document.findMany({
      where: { status: "READY", userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: {
        id: true,
        title: true,
        originalFilename: true,
        type: true,
        createdAt: true,
      },
    }),
  ]);

  return (
    <AutomationConsole
      initialSettings={settings}
      googleSheetsStatus={getGoogleSheetsConfigStatus()}
      initialRuns={runs}
      initialFileTree={fileTree}
      readyDocuments={readyDocuments.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
      }))}
    />
  );
}
