import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { listLibraryDocuments } from "@/lib/library/query";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireAuthUser();
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? undefined;
    const type = url.searchParams.get("type") ?? undefined;
    const course = url.searchParams.get("course") ?? undefined;
    const quality = url.searchParams.get("quality") ?? undefined;
    const dateRangeRaw = url.searchParams.get("dateRange");
    const dateRange =
      dateRangeRaw === "24H" || dateRangeRaw === "7D" || dateRangeRaw === "30D"
        ? dateRangeRaw
        : "ALL";
    const tag = url.searchParams.get("tag") ?? undefined;
    const sortRaw = url.searchParams.get("sort");
    const sort = sortRaw === "oldest" || sortRaw === "title" ? sortRaw : "newest";

    const result = await listLibraryDocuments(
      {
        q,
        type,
        course,
        quality,
        dateRange,
        tag,
        sort,
      },
      undefined,
      user.id
    );

    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
