import type { NextRequest } from "next/server";
import { pool } from "@/lib/server/db";
import { ItemBody, ItemId } from "@/lib/server/schemas";
import { checkOrigin, error, json, requireUser } from "@/lib/server/security";

type Ctx = { params: Promise<{ id: string }> };

const MAX_ITEMS = 2000;

export async function PUT(req: NextRequest, ctx: Ctx) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  const u = await requireUser();
  if ("status" in u) return u;
  const id = ItemId.safeParse((await ctx.params).id);
  const body = ItemBody.safeParse(await req.json().catch(() => null));
  if (!id.success || !body.success) return error("Invalid request", 400);

  const db = pool();
  const vault = await db.query("SELECT 1 FROM user_vaults WHERE user_id = $1", [u.userId]);
  if (!vault.rowCount) return error("Vault not found", 404);
  const { rows } = await db.query<{ n: string; exists: boolean }>(
    "SELECT count(*) AS n, bool_or(id = $2) AS exists FROM user_vault_items WHERE user_id = $1",
    [u.userId, id.data],
  );
  if (Number(rows[0].n) >= MAX_ITEMS && !rows[0].exists) return error("Your vault is full", 409);
  await db.query(
    `INSERT INTO user_vault_items (user_id, id, iv, ciphertext, updated_at) VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (user_id, id) DO UPDATE SET iv = EXCLUDED.iv, ciphertext = EXCLUDED.ciphertext, updated_at = now()`,
    [u.userId, id.data, body.data.iv, body.data.ciphertext],
  );
  return json({ ok: true });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  const u = await requireUser();
  if ("status" in u) return u;
  const id = ItemId.safeParse((await ctx.params).id);
  if (!id.success) return error("Invalid request", 400);
  await pool().query("DELETE FROM user_vault_items WHERE user_id = $1 AND id = $2", [u.userId, id.data]);
  return json({ ok: true });
}
