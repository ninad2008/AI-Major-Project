import { NextResponse, type NextRequest } from "next/server";
import {
  checkRateLimit,
  getClientIdentifier,
  rateLimitHeaders,
  verifySameOriginCsrf,
} from "@/lib/security";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/documents",
  "/library",
  "/prompt-lab",
  "/test-cases",
  "/workflow",
  "/automation",
  "/settings",
];

function hasAuthSessionCookie(request: NextRequest): boolean {
  return (
    request.cookies.has("authjs.session-token") ||
    request.cookies.has("__Secure-authjs.session-token") ||
    request.cookies.has("next-auth.session-token") ||
    request.cookies.has("__Secure-next-auth.session-token")
  );
}

function getRateBucketForPath(pathname: string, method: string): { bucket: string; limit: number } {
  if (pathname.startsWith("/api/auth/")) {
    return { bucket: "auth", limit: 30 };
  }
  if (pathname === "/api/documents" && method === "POST") {
    return { bucket: "upload", limit: 25 };
  }
  if (
    pathname.startsWith("/api/prompt-lab/") ||
    pathname.startsWith("/api/test-cases/run") ||
    pathname.endsWith("/explanation") ||
    pathname.endsWith("/reprocess")
  ) {
    return { bucket: "ai", limit: 40 };
  }
  return { bucket: "api", limit: 180 };
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // 1. API protection: CSRF Origin check + Rate Limiting + Request ID correlation
  if (pathname.startsWith("/api/")) {
    const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();

    // Allow Auth.js OAuth callback routes (Auth.js validates OAuth state/CSRF internally)
    const isAuthCallback = pathname.startsWith("/api/auth/callback/");
    if (!isAuthCallback) {
      const csrf = verifySameOriginCsrf(request);
      if (!csrf.ok) {
        return NextResponse.json(
          { error: { code: "CSRF_FORBIDDEN", message: csrf.reason, requestId } },
          { status: 403, headers: { "X-Request-Id": requestId } }
        );
      }
    }

    const { bucket, limit } = getRateBucketForPath(pathname, request.method);
    const rate = checkRateLimit(`${bucket}:${getClientIdentifier(request)}`, {
      limit,
      windowMs: 60_000,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Too many requests. Please slow down and try again shortly.",
            requestId,
          },
        },
        {
          status: 429,
          headers: { ...rateLimitHeaders(rate), "X-Request-Id": requestId },
        }
      );
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-request-id", requestId);
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("X-Request-Id", requestId);
    for (const [k, v] of Object.entries(rateLimitHeaders(rate))) {
      res.headers.set(k, v);
    }
    return res;
  }

  // 2. Protected app routes: redirect unauthenticated requests to /sign-in
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (isProtected && !hasAuthSessionCookie(request)) {
    const signInUrl = new URL("/sign-in", request.url);
    signInUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/:path*",
    "/dashboard/:path*",
    "/documents/:path*",
    "/library/:path*",
    "/prompt-lab/:path*",
    "/test-cases/:path*",
    "/workflow/:path*",
    "/automation/:path*",
    "/settings/:path*",
  ],
};
