import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { deleteAllDocumentsForUser } from "@/lib/ownership";

export const dynamic = "force-dynamic";

export async function DELETE() {
  try {
    const user = await requireAuthUser();
    const result = await deleteAllDocumentsForUser(user.id);
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
