import type { NextRequest } from "next/server";
import { checkOrigin, destroySession, json } from "@/lib/server/security";

export async function POST(req: NextRequest) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  await destroySession();
  return json({ ok: true });
}
