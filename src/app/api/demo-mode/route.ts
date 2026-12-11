import { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthUser } from "@/lib/auth-session";
import { errorResponse, okResponse } from "@/lib/errors";
import {
  clearDemoWorkspace,
  getDemoWorkspaceStatus,
  preloadDemoWorkspace,
} from "@/lib/demo-mode/manager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DemoModeActionSchema = z.object({
  action: z.enum(["load", "reset", "clear"]),
});

export async function GET() {
  try {
    const user = await requireAuthUser();
    const status = await getDemoWorkspaceStatus(user.id);
    return okResponse(status);
  } catch (error) {
    return errorResponse(error, { route: "/api/demo-mode", method: "GET" });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const { action } = DemoModeActionSchema.parse(body);

    if (action === "clear") {
      const cleared = await clearDemoWorkspace(user.id);
      const status = await getDemoWorkspaceStatus(user.id);
      return okResponse({ action, cleared, status });
    }

    const status = await preloadDemoWorkspace(user.id, {
      forceReset: action === "reset",
    });

    return okResponse({ action, status });
  } catch (error) {
    return errorResponse(error, { route: "/api/demo-mode", method: "POST" });
  }
}
