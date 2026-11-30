import { getMeta } from "@/lib/server/db";
import { error, json } from "@/lib/server/security";

// Public: tells the client whether the vault exists and which KDF salt to use.
// The salt is not secret; it only prevents precomputed attacks.
export async function GET() {
  try {
    const meta = await getMeta();
    if (!meta) return json({ initialized: false, setupConfigured: Boolean(process.env.SETUP_TOKEN) });
    return json({ initialized: true, salt: meta.kdf_salt, iterations: meta.kdf_iterations });
  } catch (e) {
    console.error("params failed", e);
    return error("Server not configured", 503);
  }
}
