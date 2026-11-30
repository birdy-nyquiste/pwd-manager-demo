import type { NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { ItemBody, ItemId } from "@/lib/server/schemas";
import { checkOrigin, error, json, requireSession } from "@/lib/server/security";

type Ctx = { params: Promise<{ id: string }> };

const MAX_ITEMS = 2000;

export async function PUT(req: NextRequest, ctx: Ctx) {
  const bad = checkOrigin(req) ?? (await requireSession());
  if (bad) return bad;
  const id = ItemId.safeParse((await ctx.params).id);
  const body = ItemBody.safeParse(await req.json().catch(() => null));
  if (!id.success || !body.success) return error("Invalid request", 400);

  const pool = await db();
  const { rows } = await pool.query<{ n: string }>("SELECT count(*) AS n FROM vault_items");
  if (Number(rows[0].n) >= MAX_ITEMS) {
    const exists = await pool.query("SELECT 1 FROM vault_items WHERE id = $1", [id.data]);
    if (!exists.rowCount) return error("Vault is full", 409);
  }
  await pool.query(
    `INSERT INTO vault_items (id, iv, ciphertext, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (id) DO UPDATE SET iv = EXCLUDED.iv, ciphertext = EXCLUDED.ciphertext, updated_at = now()`,
    [id.data, body.data.iv, body.data.ciphertext],
  );
  return json({ ok: true });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const bad = checkOrigin(req) ?? (await requireSession());
  if (bad) return bad;
  const id = ItemId.safeParse((await ctx.params).id);
  if (!id.success) return error("Invalid request", 400);
  await (await db()).query("DELETE FROM vault_items WHERE id = $1", [id.data]);
  return json({ ok: true });
}
