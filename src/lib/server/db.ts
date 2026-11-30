import "server-only";
import { Pool } from "pg";

// The vault tables only ever hold ciphertext, the KDF salt and parameters,
// and each user's vault key wrapped by a key derived from their phrase.
// Nothing in them is readable without the phrase, which never leaves the browser.

declare global {
  var __vaultPool: Pool | undefined;
}

export function pool(): Pool {
  if (!globalThis.__vaultPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
    globalThis.__vaultPool = new Pool({
      connectionString,
      max: 3,
      ssl: isLocal ? undefined : { rejectUnauthorized: true },
    });
  }
  return globalThis.__vaultPool;
}

/** App-owned tables. Better Auth's own tables are created by its migrator. */
export const VAULT_SCHEMA = `
CREATE TABLE IF NOT EXISTS user_vaults (
  user_id        TEXT PRIMARY KEY,
  kdf            JSONB NOT NULL,
  wrapped_key    TEXT NOT NULL,
  wrapped_key_iv TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS user_vault_items (
  user_id    TEXT NOT NULL,
  id         UUID NOT NULL,
  iv         TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  count        INT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL
);
`;
