import path from "node:path";

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  timestamps: number[];
}

const globalRateStore = globalThis as unknown as {
  __studylensRateBuckets?: Map<string, BucketEntry>;
  __studylensRateLastSweep?: number;
};

function getRateBuckets(): Map<string, BucketEntry> {
  if (!globalRateStore.__studylensRateBuckets) {
    globalRateStore.__studylensRateBuckets = new Map();
  }
  return globalRateStore.__studylensRateBuckets;
}

export function clearRateLimitBuckets(): void {
  getRateBuckets().clear();
}

export function getClientIdentifier(request: Request, userId?: string | null): string {
  if (userId) return `user:${userId}`;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return `ip:${first}`;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return `ip:${realIp}`;
  return "ip:local";
}

export function checkRateLimit(key: string, options: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const buckets = getRateBuckets();

  // Periodic cleanup to keep memory bounded
  const lastSweep = globalRateStore.__studylensRateLastSweep ?? 0;
  if (now - lastSweep > 60_000) {
    for (const [k, entry] of buckets.entries()) {
      const latest = entry.timestamps[entry.timestamps.length - 1] ?? 0;
      if (now - latest > 120_000) {
        buckets.delete(k);
      }
    }
    globalRateStore.__studylensRateLastSweep = now;
  }

  const windowStart = now - options.windowMs;
  const entry = buckets.get(key) ?? { timestamps: [] };
  const recent = entry.timestamps.filter((t) => t > windowStart);

  if (recent.length >= options.limit) {
    const oldest = recent[0] ?? now;
    const resetAt = oldest + options.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
    buckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      limit: options.limit,
      remaining: 0,
      resetAt,
      retryAfterSeconds,
    };
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });
  const resetAt = (recent[0] ?? now) + options.windowMs;

  return {
    allowed: true,
    limit: options.limit,
    remaining: Math.max(0, options.limit - recent.length),
    resetAt,
    retryAfterSeconds: 0,
  };
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
    ...(result.allowed ? {} : { "Retry-After": String(result.retryAfterSeconds) }),
  };
}

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Verifies same-origin CSRF guarantees on state-changing requests using
 * Fetch Metadata (`Sec-Fetch-Site`) and `Origin`/`Referer` vs `Host`.
 */
export function verifySameOriginCsrf(
  request: Request
): { ok: true } | { ok: false; reason: string } {
  const method = request.method.toUpperCase();
  if (!MUTATION_METHODS.has(method)) {
    return { ok: true };
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase().trim();
  if (secFetchSite === "cross-site") {
    return { ok: false, reason: "Cross-site state-changing request rejected by CSRF protection." };
  }

  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();

  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (host && originHost !== host) {
        return {
          ok: false,
          reason: `CSRF Origin mismatch: "${originHost}" does not match "${host}".`,
        };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: "Malformed Origin header." };
    }
  }

  const referer = request.headers.get("referer")?.trim();
  if (referer) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (host && refHost !== host) {
        return {
          ok: false,
          reason: `CSRF Referer mismatch: "${refHost}" does not match "${host}".`,
        };
      }
    } catch {
      return { ok: false, reason: "Malformed Referer header." };
    }
  }

  return { ok: true };
}

/**
 * Sanitizes untrusted uploaded filenames:
 * - Removes directory traversal segments, null bytes, control chars, and Unicode BiDi RLO spoofing chars
 * - Normalizes whitespace and preserves a single clean extension
 */
export function sanitizeUploadFilename(rawName: string): string {
  // Strip null bytes, ASCII control chars, and Unicode BiDi override characters (e.g., U+202E RLO)
  const stripped = rawName
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[\u202A-\u202E\u2066-\u2069\u200E\u200F]/g, "")
    .replace(/\\/g, "/");

  const base = path.posix.basename(stripped).trim();
  const ext = path.posix
    .extname(base)
    .toLowerCase()
    .replace(/[^.a-z0-9]/g, "");
  const stemRaw = ext ? base.slice(0, base.length - ext.length) : base;

  const safeStem = stemRaw
    .replace(/\.{2,}/g, ".")
    .replace(/[^a-zA-Z0-9._\s-]/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^[._\s-]+|[._\s-]+$/g, "")
    .slice(0, 110);

  return `${safeStem || "document"}${ext}`;
}

export function sanitizeDocumentTitle(rawTitle: string, fallback = "Untitled Document"): string {
  const cleaned = rawTitle
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  return cleaned || fallback;
}
