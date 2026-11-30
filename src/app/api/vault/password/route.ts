import type { NextRequest } from "next/server";
import { db, getMeta } from "@/lib/server/db";
import { PasswordChangeBody } from "@/lib/server/schemas";
import {
  checkOrigin,
  clientIp,
  createSession,
  destroyAllSessions,
  error,
  json,
  rateLimit,
  requireSession,
  safeEqual,
  sha256,
} from "@/lib/server/security";

// Master password change: the client re-wraps the same vault key under the
// new password, so no item has to be re-encrypted.
export async function POST(req: NextRequest) {
  const bad = checkOrigin(req) ?? (await requireSession());
  if (bad) return bad;
  if (!(await rateLimit(`pwchange:${clientIp(req)}`, 5, 15 * 60_000))) return error("Too many attempts", 429);

  const parsed = PasswordChangeBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error("Invalid request", 400);
  const b = parsed.data;

  const meta = await getMeta();
  if (!meta) return error("Vault not set up", 404);
  if (!safeEqual(sha256(b.currentAuthKey), meta.auth_hash)) return error("Current master password is wrong", 401);

  await (await db()).query(
    `UPDATE vault_meta SET kdf_salt = $1, kdf_iterations = $2, auth_hash = $3, wrapped_key = $4,
       wrapped_key_iv = $5, updated_at = now() WHERE id = 1`,
    [b.salt, b.iterations, sha256(b.authKey), b.wrappedKey, b.wrappedKeyIv],
  );
  await destroyAllSessions();
  await createSession();
  return json({ ok: true });
}
