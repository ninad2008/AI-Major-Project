import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { buildOutputsZipBuffer } from "@/lib/automation/outputs-fs";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireAuthUser();
    const url = new URL(request.url);
    const dir = url.searchParams.get("dir")?.trim() || undefined;
    const { buffer, downloadName } = await buildOutputsZipBuffer(dir);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${downloadName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
