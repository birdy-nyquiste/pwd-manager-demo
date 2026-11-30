import type { NextRequest } from "next/server";
import { getMeta } from "@/lib/server/db";
import { UnlockBody } from "@/lib/server/schemas";
import { checkOrigin, clientIp, createSession, error, json, rateLimit, safeEqual, sha256 } from "@/lib/server/security";

export async function POST(req: NextRequest) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  // Per-IP and global limits: the auth key is already stretched by 600k
  // PBKDF2 rounds in the browser, and these caps stop online guessing.
  if (!(await rateLimit(`unlock:${clientIp(req)}`, 5, 15 * 60_000))) return error("Too many attempts. Try again later.", 429);
  if (!(await rateLimit("unlock:global", 30, 60 * 60_000))) return error("Too many attempts. Try again later.", 429);

  const parsed = UnlockBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error("Invalid request", 400);

  const meta = await getMeta();
  if (!meta) return error("Vault not set up", 404);
  if (!safeEqual(sha256(parsed.data.authKey), meta.auth_hash)) return error("Wrong master password", 401);

  await createSession();
  // The wrapped vault key is only handed out after authentication.
  return json({ wrappedKey: meta.wrapped_key, wrappedKeyIv: meta.wrapped_key_iv });
}
