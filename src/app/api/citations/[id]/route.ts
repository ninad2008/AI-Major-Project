import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { normalizeDbVerificationStatus } from "@/lib/verification";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchCitationSchema = z.object({
  verificationStatus: z.enum(["UNREVIEWED", "VERIFIED", "INCORRECT", "NEEDS_REVIEW"]),
  userNote: z.string().trim().max(500).nullable().optional(),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchCitationSchema.parse(body);

    const existing = await prisma.citation.findFirst({
      where: { id, document: { userId: user.id } },
      select: { id: true },
    });
    if (!existing) {
      throw new AppError("CITATION_NOT_FOUND", "Citation not found.", 404);
    }

    const updated = await prisma.citation.update({
      where: { id },
      data: {
        verificationStatus: parsed.verificationStatus,
        verifiedAt: parsed.verificationStatus === "VERIFIED" ? new Date() : null,
        ...(parsed.userNote !== undefined ? { userNote: parsed.userNote } : {}),
      },
    });

    return okResponse({
      id: updated.id,
      itemKey: updated.itemKey,
      verificationStatus: normalizeDbVerificationStatus(updated.verificationStatus),
      userNote: updated.userNote,
      verifiedAt: updated.verifiedAt?.toISOString() ?? null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
