import type { Instrumentation } from "next";

let processHooksRegistered = false;

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [{ createLogger }, { captureServerError }] = await Promise.all([
      import("@/lib/logger"),
      import("@/lib/monitoring"),
    ]);

    const bootLogger = createLogger("server");
    bootLogger.info("server_boot", {
      runtime: process.env.NEXT_RUNTIME,
      nodeVersion: process.version,
      aiMockMode: process.env.AI_MOCK_MODE === "true",
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      errorWebhookConfigured: Boolean(process.env.ERROR_WEBHOOK_URL?.trim()),
    });

    if (!processHooksRegistered) {
      processHooksRegistered = true;
      process.on("unhandledRejection", (reason) => {
        captureServerError(reason, { source: "node:unhandledRejection" });
      });
      process.on("uncaughtExceptionMonitor", (err) => {
        captureServerError(err, { source: "node:uncaughtException" });
      });
    }
  }
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { captureServerError } = await import("@/lib/monitoring");
    captureServerError(err, {
      source: "next:onRequestError",
      path: request.path,
      method: request.method,
      route: context.routePath,
      routeType: context.routeType,
      routerKind: context.routerKind,
    });
  }
};
