import fs from "node:fs/promises";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse } from "@/lib/errors";
import { ensureTestCasesSeeded, resolveSampleFilePath } from "@/lib/test-cases/runner";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    await ensureTestCasesSeeded();

    const tc = await prisma.testCase.findUnique({ where: { slug } });
    if (!tc) {
      throw new AppError("TEST_CASE_NOT_FOUND", `Sample for "${slug}" not found.`, 404);
    }

    const fullPath = resolveSampleFilePath(tc.samplePath);
    const buf = await fs.readFile(fullPath);

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": tc.mimeType,
        "Content-Disposition": `inline; filename="${tc.sampleFilename}"`,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
