import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { listTestCases } from "@/lib/test-cases/runner";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const testCases = await listTestCases();
    return NextResponse.json({ testCases });
  } catch (err) {
    return errorResponse(err);
  }
}
