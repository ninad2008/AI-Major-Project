import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { updateAutomationSettings } from "@/lib/automation/engine";

export const dynamic = "force-dynamic";

const UpdateSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  autoCategoriseByCourse: z.boolean().optional(),
  defaultCategory: z.string().min(1).max(60).optional(),
  saveLocalOutputs: z.boolean().optional(),
  updateMasterSpreadsheet: z.boolean().optional(),
  syncGoogleSheets: z.boolean().optional(),
  googleSheetTabName: z.string().min(1).max(60).optional(),
});

export async function PATCH(request: Request) {
  try {
    await requireAuthUser();
    const raw = await request.json().catch(() => null);
    const parsed = UpdateSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError("INVALID_SETTINGS", "Invalid automation settings payload.", 400);
    }

    const settings = await updateAutomationSettings(parsed.data);
    return NextResponse.json({ settings });
  } catch (err) {
    return errorResponse(err);
  }
}
