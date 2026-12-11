import { NextRequest } from "next/server";
import { getJobSnapshot } from "@/lib/pipeline/runner";
import { isTerminalJobStatus } from "@/lib/pipeline/types";
import { errorResponse } from "@/lib/errors";
import { requireAuthUser } from "@/lib/auth-session";
import { assertJobOwnedByUser } from "@/lib/ownership";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const POLL_INTERVAL_MS = 500;
const HEARTBEAT_INTERVAL_MS = 15_000;

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  // Verify user authentication & job ownership before opening SSE stream
  let initialSnapshot;
  try {
    const user = await requireAuthUser();
    await assertJobOwnedByUser(id, user.id);
    initialSnapshot = await getJobSnapshot(id);
  } catch (error) {
    return errorResponse(error);
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let lastSerialized = "";
      let lastHeartbeatAt = Date.now();
      let timer: ReturnType<typeof setInterval> | null = null;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      };

      const sendEvent = (eventName: string, payload: unknown) => {
        if (closed) return;
        const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
        controller.enqueue(encoder.encode(data));
      };

      request.signal.addEventListener("abort", cleanup, { once: true });

      // Emit initial state immediately
      lastSerialized = JSON.stringify(initialSnapshot);
      sendEvent("status", initialSnapshot);

      if (isTerminalJobStatus(initialSnapshot.status)) {
        sendEvent("complete", initialSnapshot);
        cleanup();
        return;
      }

      timer = setInterval(async () => {
        if (closed) return;
        try {
          const snapshot = await getJobSnapshot(id);
          const serialized = JSON.stringify(snapshot);

          if (serialized !== lastSerialized) {
            lastSerialized = serialized;
            sendEvent("status", snapshot);
          } else if (Date.now() - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
            lastHeartbeatAt = Date.now();
            controller.enqueue(encoder.encode(": keep-alive\n\n"));
          }

          if (isTerminalJobStatus(snapshot.status)) {
            sendEvent("complete", snapshot);
            cleanup();
          }
        } catch {
          sendEvent("error", { message: "Lost connection to job status." });
          cleanup();
        }
      }, POLL_INTERVAL_MS);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
