import { NextRequest } from "next/server";
import { getJobSnapshot } from "@/lib/pipeline/runner";
import { errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { assertJobOwnedByUser } from "@/lib/ownership";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    await assertJobOwnedByUser(id, user.id);
    const snapshot = await getJobSnapshot(id);
    return okResponse(snapshot);
  } catch (error) {
    return errorResponse(error);
  }
}
