import type { NextRequest } from "next/server";
import { pool } from "@/lib/server/db";
import { RotateBody } from "@/lib/server/schemas";
import { checkOrigin, error, json, rateLimit, requireUser } from "@/lib/server/security";

// Phrase change with full key rotation. The browser sends a new wrapped vault
// key and every item re-encrypted under it; all of it is swapped in one
// transaction, so the vault is never left half old and half new.
export async function POST(req: NextRequest) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  const u = await requireUser();
  if ("status" in u) return u;
  if (!(await rateLimit(`rotate:${u.userId}`, 5, 60 * 60_000))) return error("Too many attempts. Try again later.", 429);

  const body = RotateBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return error("Invalid request", 400);
  const { kdf, wrappedKey, wrappedKeyIv, items } = body.data;

  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const vault = await client.query("SELECT 1 FROM user_vaults WHERE user_id = $1 FOR UPDATE", [u.userId]);
    if (!vault.rowCount) {
      await client.query("ROLLBACK");
      return error("Vault not found", 404);
    }
    // The browser must have re-encrypted exactly the items that exist now,
    // otherwise an item added elsewhere meanwhile would be lost.
    const { rows } = await client.query<{ id: string }>("SELECT id FROM user_vault_items WHERE user_id = $1", [u.userId]);
    const current = new Set(rows.map((r) => r.id));
    const sent = new Set(items.map((i) => i.id));
    if (current.size !== sent.size || [...current].some((id) => !sent.has(id))) {
      await client.query("ROLLBACK");
      return error("Your vault changed in another window. Reload and try again.", 409);
    }
    await client.query(
      "UPDATE user_vaults SET kdf = $2, wrapped_key = $3, wrapped_key_iv = $4, updated_at = now() WHERE user_id = $1",
      [u.userId, JSON.stringify(kdf), wrappedKey, wrappedKeyIv],
    );
    for (const it of items) {
      await client.query("UPDATE user_vault_items SET iv = $3, ciphertext = $4, updated_at = now() WHERE user_id = $1 AND id = $2", [
        u.userId,
        it.id,
        it.iv,
        it.ciphertext,
      ]);
    }
    await client.query("COMMIT");
    return json({ ok: true });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("rotate failed", e instanceof Error ? e.message : e);
    return error("Couldn't change the phrase. Nothing was changed.", 500);
  } finally {
    client.release();
  }
}
