import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { getWorkflowTelemetry } from "@/lib/workflow/telemetry";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAuthUser();
    const snapshot = await getWorkflowTelemetry(undefined, user.id);
    return NextResponse.json(snapshot);
  } catch (err) {
    return errorResponse(err);
  }
}
