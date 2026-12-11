import "server-only";
import { z } from "zod";

const booleanEnv = z
  .union([z.boolean(), z.string()])
  .optional()
  .default("false")
  .transform((value) => {
    if (typeof value === "boolean") return value;
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  });

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required").default("file:./dev.db"),
  AUTH_SECRET: z.string().optional().default(""),
  AUTH_URL: z.string().optional().default("http://localhost:3000"),
  AUTH_GOOGLE_ID: z.string().optional().default(""),
  AUTH_GOOGLE_SECRET: z.string().optional().default(""),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().min(1).default("gemini-2.5-flash"),
  AI_MOCK_MODE: booleanEnv,
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180000).default(45000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(6).default(3),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().min(1).max(100).default(20),
  UPLOAD_STORAGE_DIR: z.string().min(1).default("./storage/uploads"),
  OUTPUTS_STORAGE_DIR: z.string().min(1).default("./outputs"),
  GOOGLE_SHEETS_SPREADSHEET_ID: z.string().optional().default(""),
  GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON: z.string().optional().default(""),
  GOOGLE_SHEETS_WEBHOOK_URL: z.string().optional().default(""),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  LOG_FORMAT: z.enum(["json", "pretty"]).optional().default("json"),
  ERROR_WEBHOOK_URL: z.string().optional().default(""),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function getServerEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${details}`);
  }

  return parsed.data;
}

export function isGeminiConfigured(): boolean {
  const { GEMINI_API_KEY } = getServerEnv();
  return GEMINI_API_KEY.trim().length > 0;
}

export function isAiMockMode(): boolean {
  return getServerEnv().AI_MOCK_MODE;
}

export function isGoogleAuthConfigured(): boolean {
  const env = getServerEnv();
  return env.AUTH_GOOGLE_ID.trim().length > 0 && env.AUTH_GOOGLE_SECRET.trim().length > 0;
}

export function getGoogleSheetsConfigStatus(): {
  configured: boolean;
  mode: "service-account" | "webhook" | "none";
} {
  const env = getServerEnv();
  if (
    env.GOOGLE_SHEETS_SPREADSHEET_ID.trim().length > 0 &&
    env.GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON.trim().length > 0
  ) {
    return { configured: true, mode: "service-account" };
  }
  if (env.GOOGLE_SHEETS_WEBHOOK_URL.trim().length > 0) {
    return { configured: true, mode: "webhook" };
  }
  return { configured: false, mode: "none" };
}
