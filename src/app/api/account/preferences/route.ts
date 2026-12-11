import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";

export const dynamic = "force-dynamic";

const UpdatePreferencesSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  preferredModel: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-zA-Z0-9._:/-]+$/, "Invalid model identifier.")
    .optional(),
  defaultReadingLevel: z.enum(["SIMPLE", "STANDARD", "DETAILED"]).optional(),
});

export async function GET() {
  try {
    const user = await requireAuthUser();
    return NextResponse.json({ user });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuthUser();
    const raw = await request.json().catch(() => null);
    const parsed = UpdatePreferencesSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError(
        "INVALID_PREFERENCES",
        parsed.error.issues[0]?.message ?? "Invalid user preferences.",
        400
      );
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.preferredModel !== undefined
          ? { preferredModel: parsed.data.preferredModel }
          : {}),
        ...(parsed.data.defaultReadingLevel !== undefined
          ? { defaultReadingLevel: parsed.data.defaultReadingLevel }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        preferredModel: true,
        defaultReadingLevel: true,
      },
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    return errorResponse(err);
  }
}
