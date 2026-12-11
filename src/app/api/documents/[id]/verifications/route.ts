import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse, okResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { assertDocumentOwnedByUser } from "@/lib/ownership";
import { normalizeDbVerificationStatus, scoreToConfidenceTier } from "@/lib/verification";
import { extractUnitNumberFromLocation } from "@/components/viewer/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const upsertVerificationSchema = z.object({
  itemKey: z.string().trim().min(1).max(120),
  status: z.enum(["UNREVIEWED", "VERIFIED", "INCORRECT", "NEEDS_REVIEW"]),
  location: z.string().trim().max(160).optional(),
  region: z.string().trim().max(200).optional(),
  quote: z.string().trim().max(2000).optional(),
  confidenceScore: z.number().min(0).max(1).optional(),
  userNote: z.string().trim().max(500).nullable().optional(),
});

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    await assertDocumentOwnedByUser(id, user.id);
    const citations = await prisma.citation.findMany({
      where: { documentId: id, itemKey: { not: null } },
      select: {
        id: true,
        itemKey: true,
        verificationStatus: true,
        userNote: true,
        verifiedAt: true,
      },
    });

    const map: Record<
      string,
      {
        citationId: string;
        status: "UNREVIEWED" | "VERIFIED" | "INCORRECT" | "NEEDS_REVIEW";
        userNote: string | null;
        verifiedAt: string | null;
      }
    > = {};

    for (const c of citations) {
      if (!c.itemKey) continue;
      map[c.itemKey] = {
        citationId: c.id,
        status: normalizeDbVerificationStatus(c.verificationStatus),
        userNote: c.userNote,
        verifiedAt: c.verifiedAt?.toISOString() ?? null,
      };
    }

    return okResponse(map);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    await assertDocumentOwnedByUser(id, user.id);
    const body = await request.json();
    const parsed = upsertVerificationSchema.parse(body);

    const docExists = await prisma.document.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!docExists) {
      throw new AppError("DOCUMENT_NOT_FOUND", "Document not found.", 404);
    }

    const verifiedAt = parsed.status === "VERIFIED" ? new Date() : null;
    const pageNumber = extractUnitNumberFromLocation(parsed.location) ?? 1;
    const confidence =
      parsed.confidenceScore !== undefined
        ? scoreToConfidenceTier(parsed.confidenceScore)
        : "MEDIUM";

    const updated = await prisma.citation.upsert({
      where: {
        documentId_itemKey: {
          documentId: id,
          itemKey: parsed.itemKey,
        },
      },
      update: {
        verificationStatus: parsed.status,
        verifiedAt,
        ...(parsed.userNote !== undefined ? { userNote: parsed.userNote } : {}),
      },
      create: {
        documentId: id,
        itemKey: parsed.itemKey,
        pageNumber,
        anchorId: parsed.region ?? parsed.location ?? null,
        quote: parsed.quote && parsed.quote.length > 0 ? parsed.quote : "Source reference",
        confidence,
        verificationStatus: parsed.status,
        verifiedAt,
        userNote: parsed.userNote ?? null,
      },
      select: {
        id: true,
        itemKey: true,
        verificationStatus: true,
        userNote: true,
        verifiedAt: true,
      },
    });

    return okResponse({
      citationId: updated.id,
      itemKey: updated.itemKey,
      status: normalizeDbVerificationStatus(updated.verificationStatus),
      userNote: updated.userNote,
      verifiedAt: updated.verifiedAt?.toISOString() ?? null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
