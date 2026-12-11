import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { AppError, errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { resolveSafeOutputPath } from "@/lib/automation/outputs-fs";

export const dynamic = "force-dynamic";

function mimeTypeForExtension(ext: string): string {
  switch (ext.toLowerCase()) {
    case ".md":
      return "text/markdown; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".csv":
      return "text/csv; charset=utf-8";
    case ".xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case ".txt":
      return "text/plain; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}

export async function GET(request: Request) {
  try {
    await requireAuthUser();
    const url = new URL(request.url);
    const relPath = url.searchParams.get("path")?.trim() ?? "";
    const preview = url.searchParams.get("preview") === "1";

    if (!relPath) {
      throw new AppError("MISSING_PATH", "Query parameter 'path' is required.", 400);
    }

    const fullPath = resolveSafeOutputPath(relPath);
    const stat = await fs.stat(fullPath).catch(() => null);
    if (!stat || !stat.isFile()) {
      throw new AppError("FILE_NOT_FOUND", `Output file "${relPath}" was not found.`, 404);
    }

    const filename = path.basename(fullPath);
    const ext = path.extname(filename);

    if (preview) {
      if (ext.toLowerCase() === ".xlsx") {
        return NextResponse.json({
          filename,
          relativePath: relPath,
          isBinary: true,
          content: null,
          sizeBytes: stat.size,
        });
      }
      const text = await fs.readFile(fullPath, "utf8");
      return NextResponse.json({
        filename,
        relativePath: relPath,
        isBinary: false,
        content: text.slice(0, 120_000),
        sizeBytes: stat.size,
      });
    }

    const buffer = await fs.readFile(fullPath);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeTypeForExtension(ext),
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
