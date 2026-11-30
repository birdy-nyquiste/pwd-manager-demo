import { pool } from "@/lib/server/db";
import { json, requireUser } from "@/lib/server/security";

// GET needs no Origin check: CORS stops other origins from reading the response.
export async function GET() {
  const u = await requireUser();
  if ("status" in u) return u;
  const { rows } = await pool().query<{ id: string; iv: string; ciphertext: string; updated_at: Date }>(
    "SELECT id, iv, ciphertext, updated_at FROM user_vault_items WHERE user_id = $1 ORDER BY updated_at DESC",
    [u.userId],
  );
  return json({
    items: rows.map((r) => ({ id: r.id, iv: r.iv, ciphertext: r.ciphertext, updatedAt: r.updated_at.toISOString() })),
  });
}
