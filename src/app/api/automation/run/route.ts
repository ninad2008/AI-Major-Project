import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { assertDocumentOwnedByUser } from "@/lib/ownership";
import {
  exportAllReadyDocuments,
  listAutomationRuns,
  runAutomationForDocument,
} from "@/lib/automation/engine";
import { listOutputFileTree } from "@/lib/automation/outputs-fs";

export const dynamic = "force-dynamic";

const RunAutomationSchema = z.object({
  documentId: z.string().min(1).optional(),
  exportAllReady: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const raw = await request.json().catch(() => null);
    const parsed = RunAutomationSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError(
        "INVALID_REQUEST",
        "Provide either { documentId } or { exportAllReady: true }.",
        400
      );
    }

    if (parsed.data.exportAllReady) {
      const createdRuns = await exportAllReadyDocuments(undefined, user.id);
      const [runs, fileTree] = await Promise.all([
        listAutomationRuns(50, undefined, user.id),
        listOutputFileTree(),
      ]);
      return NextResponse.json({ createdRuns, runs, fileTree });
    }

    if (!parsed.data.documentId) {
      throw new AppError("INVALID_REQUEST", "Specify documentId or set exportAllReady: true.", 400);
    }

    await assertDocumentOwnedByUser(parsed.data.documentId, user.id);

    const run = await runAutomationForDocument(parsed.data.documentId, {
      triggeredBy: "manual",
      force: true,
    });
    const [runs, fileTree] = await Promise.all([
      listAutomationRuns(50, undefined, user.id),
      listOutputFileTree(),
    ]);

    return NextResponse.json({ run, runs, fileTree });
  } catch (err) {
    return errorResponse(err);
  }
}
