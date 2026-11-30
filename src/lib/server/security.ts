import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "./db";

export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-vault_session" : "vault_session";
const SESSION_TTL_MS = 30 * 60 * 1000; // sliding 30-minute session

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
 * must match this host and the body must be JSON. SameSite=Strict cookies
 * already block most CSRF; this is a second layer.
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

export async function createSession(): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_TTL_MS);
  const pool = await db();
  await pool.query("DELETE FROM vault_sessions WHERE expires_at < now()");
  await pool.query("INSERT INTO vault_sessions (token_hash, expires_at) VALUES ($1, $2)", [sha256(token), expires]);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

/** Validate the session cookie and slide its expiry. */
export async function requireSession(): Promise<NextResponse | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return error("Locked", 401);
  const pool = await db();
  const expires = new Date(Date.now() + SESSION_TTL_MS);
  const { rowCount } = await pool.query(
    "UPDATE vault_sessions SET expires_at = $2 WHERE token_hash = $1 AND expires_at > now()",
    [sha256(token), expires],
  );
  if (!rowCount) {
    store.delete(SESSION_COOKIE);
    return error("Locked", 401);
  }
  return null;
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await (await db()).query("DELETE FROM vault_sessions WHERE token_hash = $1", [sha256(token)]);
  store.delete(SESSION_COOKIE);
}

/** Destroy every session, used after a master password change. */
export async function destroyAllSessions(): Promise<void> {
  await (await db()).query("DELETE FROM vault_sessions");
}

/**
 * Fixed-window rate limit kept in Postgres so it holds across serverless
 * instances. Returns true when the request is allowed.
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const pool = await db();
  const { rows } = await pool.query<{ count: number }>(
    `INSERT INTO rate_limits (key, count, window_start) VALUES ($1, 1, now())
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start < now() - ($2 || ' milliseconds')::interval THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start < now() - ($2 || ' milliseconds')::interval THEN now() ELSE rate_limits.window_start END
     RETURNING count`,
    [key, String(windowMs)],
  );
  return rows[0].count <= limit;
}
