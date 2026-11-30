// Browser-only cryptography, built on the Web Crypto API.
//
//   master password ──PBKDF2-SHA256 (600k)──▶ master key (256 bits)
//        master key ──HKDF "enc"──▶ wrapping key (AES-GCM, never leaves memory)
//        master key ──HKDF "auth"─▶ auth key (sent to the server, which stores only its hash)
//
// A random vault key encrypts every account. It is stored on the server
// wrapped (encrypted) by the wrapping key, so changing the master password
// only re-wraps the vault key instead of re-encrypting every item.

export const KDF_ITERATIONS = 600_000;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

export type DerivedKeys = { wrappingKey: CryptoKey; authKey: string };

export async function deriveKeys(password: string, saltB64: string, iterations: number): Promise<DerivedKeys> {
  const baseKey = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, [
    "deriveBits",
  ]);
  const masterBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromB64(saltB64), iterations },
    baseKey,
    256,
  );
  const hkdfKey = await crypto.subtle.importKey("raw", masterBits, "HKDF", false, ["deriveKey", "deriveBits"]);
  const empty = new Uint8Array(0);
  const wrappingKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: empty, info: enc.encode("account-vault/enc/v1") },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
  const authBits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: empty, info: enc.encode("account-vault/auth/v1") },
    hkdfKey,
    256,
  );
  return { wrappingKey, authKey: toB64(authBits) };
}

export type WrappedKey = { wrappedKey: string; wrappedKeyIv: string };

/** Create a fresh vault key and return it (non-extractable) plus its wrapped form. */
export async function createVaultKey(wrappingKey: CryptoKey): Promise<{ vaultKey: CryptoKey } & WrappedKey> {
  const extractable = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const wrapped = await wrapVaultKey(extractable, wrappingKey);
  // Re-import as non-extractable so page scripts can never read the raw key.
  const vaultKey = await unwrapVaultKey(wrapped, wrappingKey);
  return { vaultKey, ...wrapped };
}

async function wrapVaultKey(key: CryptoKey, wrappingKey: CryptoKey): Promise<WrappedKey> {
  const iv = randomBytes(12);
  const wrapped = await crypto.subtle.wrapKey("raw", key, wrappingKey, { name: "AES-GCM", iv });
  return { wrappedKey: toB64(wrapped), wrappedKeyIv: toB64(iv) };
}

/** Unwrap the vault key. `extractable` is only true while re-wrapping for a password change. */
export async function unwrapVaultKey(w: WrappedKey, wrappingKey: CryptoKey, extractable = false): Promise<CryptoKey> {
  return crypto.subtle.unwrapKey(
    "raw",
    fromB64(w.wrappedKey),
    wrappingKey,
    { name: "AES-GCM", iv: fromB64(w.wrappedKeyIv) },
    { name: "AES-GCM", length: 256 },
    extractable,
    ["encrypt", "decrypt"],
  );
}

/** Re-wrap the vault key under a new wrapping key (master password change). */
export async function rewrapVaultKey(
  current: WrappedKey,
  oldWrappingKey: CryptoKey,
  newWrappingKey: CryptoKey,
): Promise<WrappedKey> {
  const key = await unwrapVaultKey(current, oldWrappingKey, true);
  return wrapVaultKey(key, newWrappingKey);
}

/**
 * Encrypt a JSON value. The item id is bound as additional authenticated data,
 * so a ciphertext cannot be swapped onto another item without detection.
 */
export async function encryptJson(vaultKey: CryptoKey, id: string, value: unknown) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(id) },
    vaultKey,
    enc.encode(JSON.stringify(value)),
  );
  return { iv: toB64(iv), ciphertext: toB64(ct) };
}

export async function decryptJson<T>(vaultKey: CryptoKey, id: string, ivB64: string, ctB64: string): Promise<T> {
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(ivB64), additionalData: enc.encode(id) },
    vaultKey,
    fromB64(ctB64),
  );
  return JSON.parse(dec.decode(pt)) as T;
}

/** Cryptographically random password with every character class present. */
export function generatePassword(length = 20): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%^&*-_=+?"];
  const all = sets.join("");
  const pick = (chars: string) => {
    // Rejection sampling avoids modulo bias.
    const limit = 256 - (256 % chars.length);
    for (;;) {
      const b = randomBytes(1)[0];
      if (b < limit) return chars[b % chars.length];
    }
  };
  const out = sets.map(pick);
  while (out.length < length) out.push(pick(all));
  // Fisher–Yates shuffle with unbiased random indexes.
  for (let i = out.length - 1; i > 0; i--) {
    const j = Number(crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join("");
}

/** Rough strength estimate in bits, used for the setup meter only. */
export function estimateBits(pw: string): number {
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
  if (/[^\x00-\x7F]/.test(pw)) pool += 100;
  const unique = new Set(pw).size;
  return Math.round(Math.min(pw.length, unique * 1.5) * Math.log2(Math.max(pool, 1)));
}
