import type { NextRequest } from "next/server";
import { pool } from "@/lib/server/db";
import { VaultBody } from "@/lib/server/schemas";
import { checkOrigin, error, json, requireUser } from "@/lib/server/security";

type Row = { kdf: unknown; wrapped_key: string; wrapped_key_iv: string };

// The signed-in user's wrapped vault key and KDF settings. Wrapped means it
// is encrypted by a key only the user's phrase can produce.
export async function GET() {
  const u = await requireUser();
  if ("status" in u) return u;
  const { rows } = await pool().query<Row>("SELECT kdf, wrapped_key, wrapped_key_iv FROM user_vaults WHERE user_id = $1", [u.userId]);
  const r = rows[0];
  return json({ vault: r ? { kdf: r.kdf, wrappedKey: r.wrapped_key, wrappedKeyIv: r.wrapped_key_iv } : null });
}

// Create the vault once, right after the user chooses a phrase.
export async function POST(req: NextRequest) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  const u = await requireUser();
  if ("status" in u) return u;
  const body = VaultBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return error("Invalid request", 400);
  const { kdf, wrappedKey, wrappedKeyIv } = body.data;
  const { rowCount } = await pool().query(
    `INSERT INTO user_vaults (user_id, kdf, wrapped_key, wrapped_key_iv) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO NOTHING`,
    [u.userId, JSON.stringify(kdf), wrappedKey, wrappedKeyIv],
  );
  if (!rowCount) return error("Vault already exists", 409);
  return json({ ok: true });
}
