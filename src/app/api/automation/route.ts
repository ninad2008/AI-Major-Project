import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getGoogleSheetsConfigStatus } from "@/lib/env";
import { errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { getOrCreateAutomationSettings, listAutomationRuns } from "@/lib/automation/engine";
import { listOutputFileTree } from "@/lib/automation/outputs-fs";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAuthUser();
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

    return NextResponse.json({
      settings,
      googleSheets: getGoogleSheetsConfigStatus(),
      runs,
      fileTree,
      readyDocuments: readyDocuments.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
