import type { NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { SetupBody } from "@/lib/server/schemas";
import { checkOrigin, clientIp, createSession, error, json, rateLimit, safeEqual, sha256 } from "@/lib/server/security";

// One-time vault creation. Requires the SETUP_TOKEN set in the environment,
// so nobody who finds the URL first can claim the vault.
export async function POST(req: NextRequest) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  if (!(await rateLimit(`setup:${clientIp(req)}`, 5, 15 * 60_000))) return error("Too many attempts", 429);

  const expected = process.env.SETUP_TOKEN;
  if (!expected || expected.length < 16) return error("SETUP_TOKEN is not configured (min 16 chars)", 503);

  const parsed = SetupBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error("Invalid request", 400);
  const b = parsed.data;
  if (!safeEqual(b.setupToken, expected)) return error("Invalid setup token", 403);

  const pool = await db();
  const { rowCount } = await pool.query(
    `INSERT INTO vault_meta (id, kdf_salt, kdf_iterations, auth_hash, wrapped_key, wrapped_key_iv)
     VALUES (1, $1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING`,
    [b.salt, b.iterations, sha256(b.authKey), b.wrappedKey, b.wrappedKeyIv],
  );
  if (!rowCount) return error("Vault already exists", 409);

  await createSession();
  return json({ ok: true });
}
