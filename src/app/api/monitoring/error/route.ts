import { NextRequest } from "next/server";
import { z } from "zod";
import { captureServerError } from "@/lib/monitoring";
import { errorResponse, okResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ClientErrorReportSchema = z.object({
  name: z.string().trim().min(1).max(120).optional().default("ClientError"),
  message: z.string().trim().min(1).max(500),
  digest: z.string().trim().max(120).optional(),
  route: z.string().trim().max(240).optional(),
  boundary: z.string().trim().max(80).optional().default("error-boundary"),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = ClientErrorReportSchema.parse(body);

    const captured = captureServerError(
      {
        name: parsed.name,
        message: parsed.message,
        digest: parsed.digest,
      },
      {
        source: `client:${parsed.boundary}`,
        route: parsed.route,
        method: "CLIENT",
        requestId: request.headers.get("x-request-id") ?? undefined,
      }
    );

    return okResponse({ recorded: true, errorId: captured.id }, 202);
  } catch (error) {
    return errorResponse(error, { route: "/api/monitoring/error", method: "POST" });
  }
}
