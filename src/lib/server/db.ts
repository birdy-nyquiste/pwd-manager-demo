import "server-only";
import { Pool } from "pg";

// The database only ever holds ciphertext, the KDF salt, and a hash of the
// auth key. Nothing in it is readable without the master password.

declare global {
  var __vaultPool: Pool | undefined;
  var __vaultSchemaReady: Promise<void> | undefined;
}

function pool(): Pool {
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

const SCHEMA = `
CREATE TABLE IF NOT EXISTS vault_meta (
  id            INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  kdf_salt      TEXT NOT NULL,
  kdf_iterations INT NOT NULL,
  auth_hash     TEXT NOT NULL,
  wrapped_key   TEXT NOT NULL,
  wrapped_key_iv TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vault_items (
  id         UUID PRIMARY KEY,
  iv         TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vault_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  count        INT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL
);
`;

export async function db() {
  const p = pool();
  if (!globalThis.__vaultSchemaReady) {
    globalThis.__vaultSchemaReady = p.query(SCHEMA).then(() => undefined);
    globalThis.__vaultSchemaReady.catch(() => (globalThis.__vaultSchemaReady = undefined));
  }
  await globalThis.__vaultSchemaReady;
  return p;
}

export type VaultMeta = {
  kdf_salt: string;
  kdf_iterations: number;
  auth_hash: string;
  wrapped_key: string;
  wrapped_key_iv: string;
};

export async function getMeta(): Promise<VaultMeta | null> {
  const { rows } = await (await db()).query<VaultMeta>(
    "SELECT kdf_salt, kdf_iterations, auth_hash, wrapped_key, wrapped_key_iv FROM vault_meta WHERE id = 1",
  );
  return rows[0] ?? null;
}
