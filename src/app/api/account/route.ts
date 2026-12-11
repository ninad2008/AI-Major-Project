import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { deleteUserAccountCompletely } from "@/lib/ownership";

export const dynamic = "force-dynamic";

const DeleteAccountSchema = z.object({
  confirm: z.literal("DELETE"),
});

export async function DELETE(request: Request) {
  try {
    const user = await requireAuthUser();
    const raw = await request.json().catch(() => null);
    const parsed = DeleteAccountSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError(
        "CONFIRMATION_REQUIRED",
        'Type "DELETE" to confirm permanent account deletion.',
        400
      );
    }

    const result = await deleteUserAccountCompletely(user.id);
    return NextResponse.json({
      ok: true,
      deletedDocuments: result.deletedDocuments,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
