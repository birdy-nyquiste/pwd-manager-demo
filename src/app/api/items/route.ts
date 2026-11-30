import { db } from "@/lib/server/db";
import { json, requireSession } from "@/lib/server/security";

// GET needs no Origin check: the SameSite=Strict cookie is never sent
// cross-site, and CORS stops other origins from reading the response.
export async function GET() {
  const bad = await requireSession();
  if (bad) return bad;
  const { rows } = await (await db()).query<{ id: string; iv: string; ciphertext: string; updated_at: Date }>(
    "SELECT id, iv, ciphertext, updated_at FROM vault_items ORDER BY updated_at DESC",
  );
  return json({
    items: rows.map((r) => ({ id: r.id, iv: r.iv, ciphertext: r.ciphertext, updatedAt: r.updated_at.toISOString() })),
  });
}
