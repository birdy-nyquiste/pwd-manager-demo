// Browser-only cryptography.
//
//   phrase ──normalize──▶ Argon2id (64 MiB, 3 passes) ──▶ master key (32 bytes)
//   master key ──HKDF-SHA256──▶ wrapping key (AES-GCM, memory only)
//   wrapping key ──wraps──▶ vault key (random AES-256, the only key on account data)
//   vault key ──AES-256-GCM, AAD = user:item──▶ each account
//
// The server stores the salt, the KDF settings and the wrapped vault key. It
// never receives the phrase or anything derived from it. A wrong phrase is
// detected here, because unwrapping the vault key fails its integrity check.

import { argon2id } from "hash-wasm";

export type Kdf = { v: 1; alg: "argon2id"; m: number; t: number; p: number; salt: string };
export type WrappedKey = { wrappedKey: string; wrappedKeyIv: string };

/** Current KDF settings for new vaults and rotations. Stored per vault, so they can be raised later. */
export function newKdf(): Kdf {
  return { v: 1, alg: "argon2id", m: 64 * 1024, t: 3, p: 1, salt: toB64(randomBytes(16)) };
}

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

/**
 * The same phrase typed on different keyboards, or with a stray space,
 * should give the same key. Case is kept as typed.
 */
export function normalizePhrase(phrase: string): string {
  return phrase.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

/** Derive the wrapping key from the phrase. Takes about a second by design. */
export async function deriveWrappingKey(phrase: string, kdf: Kdf): Promise<CryptoKey> {
  if (kdf.v !== 1 || kdf.alg !== "argon2id") throw new Error("Unsupported key settings");
  const master = await argon2id({
    password: normalizePhrase(phrase),
    salt: fromB64(kdf.salt),
    memorySize: kdf.m,
    iterations: kdf.t,
    parallelism: kdf.p,
    hashLength: 32,
    outputType: "binary",
  });
  const hkdfKey = await crypto.subtle.importKey("raw", new Uint8Array(master), "HKDF", false, ["deriveKey"]);
  master.fill(0);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: enc.encode("account-vault/wrap/v2") },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

/** Create a fresh random vault key; returns it (non-extractable) plus its wrapped form. */
export async function createVaultKey(wrappingKey: CryptoKey): Promise<{ vaultKey: CryptoKey } & WrappedKey> {
  const extractable = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const iv = randomBytes(12);
  const wrapped = await crypto.subtle.wrapKey("raw", extractable, wrappingKey, { name: "AES-GCM", iv });
  const w = { wrappedKey: toB64(wrapped), wrappedKeyIv: toB64(iv) };
  // Re-import as non-extractable so page scripts can never read the raw key.
  const vaultKey = await unwrapVaultKey(w, wrappingKey);
  return { vaultKey, ...w };
}

/** Throws when the phrase was wrong (the AES-GCM integrity check fails). */
export async function unwrapVaultKey(w: WrappedKey, wrappingKey: CryptoKey): Promise<CryptoKey> {
  return crypto.subtle.unwrapKey(
    "raw",
    fromB64(w.wrappedKey),
    wrappingKey,
    { name: "AES-GCM", iv: fromB64(w.wrappedKeyIv) },
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypt a JSON value. The user id and item id are bound as additional
 * authenticated data, so a ciphertext can't be moved to another item or
 * another user without failing to decrypt.
 */
export async function encryptJson(vaultKey: CryptoKey, userId: string, id: string, value: unknown) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(`${userId}:${id}`) },
    vaultKey,
    enc.encode(JSON.stringify(value)),
  );
  return { iv: toB64(iv), ciphertext: toB64(ct) };
}

export async function decryptJson<T>(vaultKey: CryptoKey, userId: string, id: string, ivB64: string, ctB64: string): Promise<T> {
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(ivB64), additionalData: enc.encode(`${userId}:${id}`) },
    vaultKey,
    fromB64(ctB64),
  );
  return JSON.parse(dec.decode(pt)) as T;
}

/** Cryptographically random password with every character class present. */
export function generatePassword(length = 20): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%^&*-_=+?"];
  const all = sets.join("");
  const out = sets.map((s) => s[randomIndex(s.length)]);
  while (out.length < length) out.push(all[randomIndex(all.length)]);
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join("");
}

/** Unbiased random integer in [0, n) via rejection sampling. */
export function randomIndex(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  for (;;) {
    const x = crypto.getRandomValues(new Uint32Array(1))[0];
    if (x < limit) return x % n;
  }
}

/** Rough strength estimate in bits, for the meter only. */
export function estimateBits(phrase: string): number {
  const p = normalizePhrase(phrase);
  const words = p.split(" ").filter(Boolean);
  let pool = 0;
  if (/[a-z]/.test(p)) pool += 26;
  if (/[A-Z]/.test(p)) pool += 26;
  if (/[0-9]/.test(p)) pool += 10;
  if (/[^\p{L}\p{N}\s]/u.test(p)) pool += 33;
  // CJK characters: count each as roughly a common-character choice.
  const cjk = (p.match(/\p{Script=Han}/gu) ?? []).length;
  const latinLen = p.replace(/\p{Script=Han}/gu, "").replace(/\s/g, "").length;
  const unique = new Set(p.replace(/\s/g, "")).size;
  const latinBits = Math.min(latinLen, unique * 1.5) * Math.log2(Math.max(pool, 1)) * 0.6;
  const cjkBits = cjk * 5.5; // common characters, heavily discounted: Chinese text is predictable
  const charBits = latinBits + cjkBits;
  // Several separate words: count each as a pick from a ~2,000-word vocabulary.
  const wordBits = words.length >= 3 ? words.filter((w) => w.length >= 2).length * 11 : 0;
  return Math.round(Math.max(charBits, wordBits));
}

/** Minimum estimated strength for a phrase. Generated phrases pass easily. */
export const MIN_PHRASE_BITS = 50;
