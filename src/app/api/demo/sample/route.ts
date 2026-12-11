import fs from "node:fs/promises";
import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { resolveSampleFilePath } from "@/lib/test-cases/runner";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const filePath = resolveSampleFilePath("samples/01-clean-lecture-notes.pdf");
    const buffer = await fs.readFile(filePath);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="01-clean-lecture-notes.pdf"',
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
