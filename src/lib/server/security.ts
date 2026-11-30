import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { pool } from "./db";

export function sha256(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("base64");
}

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function error(message: string, status: number) {
  return json({ error: message }, status);
}

/**
 * Reject cross-site requests on every state-changing route: the Origin header
 * must match this host and the body must be JSON. Session cookies are
 * SameSite=Lax, so this is the main CSRF guard for the app's own routes.
 */
export function checkOrigin(req: NextRequest): NextResponse | null {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return error("Forbidden", 403);
  try {
    if (new URL(origin).host !== host) return error("Forbidden", 403);
  } catch {
    return error("Forbidden", 403);
  }
  if (req.method !== "GET" && req.method !== "DELETE") {
    const ct = req.headers.get("content-type") ?? "";
    if (!ct.startsWith("application/json")) return error("Unsupported media type", 415);
  }
  return null;
}

export function clientIp(req: NextRequest): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

/** Resolve the signed-in user, or a 401 response. */
export async function requireUser(): Promise<{ userId: string } | NextResponse> {
  // Imported lazily so this module stays usable from auth.ts without a cycle.
  const { auth, ready } = await import("./auth");
  await ready();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return error("Signed out", 401);
  return { userId: session.user.id };
}

/**
 * Fixed-window rate limit kept in Postgres so it holds across serverless
 * instances. Returns true when the request is allowed.
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const { rows } = await pool().query<{ count: number }>(
    `INSERT INTO rate_limits (key, count, window_start) VALUES ($1, 1, now())
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start < now() - ($2 || ' milliseconds')::interval THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start < now() - ($2 || ' milliseconds')::interval THEN now() ELSE rate_limits.window_start END
     RETURNING count`,
    [key, String(windowMs)],
  );
  return rows[0].count <= limit;
}
