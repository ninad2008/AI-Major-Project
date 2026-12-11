import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse } from "@/lib/errors";
import { readStoredFile } from "@/lib/storage";
import { requireAuthUser } from "@/lib/auth-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const document = await prisma.document.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true,
        originalFilename: true,
        mimeType: true,
        storagePath: true,
      },
    });

    if (!document || document.storagePath === "pending") {
      throw new AppError("DOCUMENT_NOT_FOUND", "Document file not found.", 404);
    }

    const fileBuffer = await readStoredFile(document.storagePath);
    const safeFilename = document.originalFilename.replace(/["\r\n]/g, "_");

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": document.mimeType,
        "Content-Length": String(fileBuffer.length),
        "Content-Disposition": `inline; filename="${safeFilename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
