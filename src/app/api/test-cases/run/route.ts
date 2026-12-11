import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { runAllTestCases, runSingleTestCase } from "@/lib/test-cases/runner";

export const dynamic = "force-dynamic";

const RunBodySchema = z.object({
  slug: z.string().min(1).max(120).optional(),
  runAll: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const raw = await request.json().catch(() => null);
    const parsed = RunBodySchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError("INVALID_REQUEST", "Provide either { slug } or { runAll: true }.", 400);
    }

    if (parsed.data.runAll) {
      const result = await runAllTestCases(undefined, user.id);
      return NextResponse.json(result);
    }

    if (!parsed.data.slug) {
      throw new AppError("INVALID_REQUEST", "Specify a test case slug or set runAll: true.", 400);
    }

    const result = await runSingleTestCase(parsed.data.slug, undefined, user.id);
    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
