import "server-only";
import { z } from "zod";

const b64 = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/);

export const Iv = b64(32);
export const WrappedKey = b64(128);

/** Key-derivation settings stored with each vault, versioned for future upgrades. */
export const Kdf = z.object({
  v: z.literal(1),
  alg: z.literal("argon2id"),
  m: z.number().int().min(19_456).max(1_048_576), // KiB
  t: z.number().int().min(2).max(10),
  p: z.number().int().min(1).max(4),
  salt: b64(64),
});

export const VaultBody = z.object({ kdf: Kdf, wrappedKey: WrappedKey, wrappedKeyIv: Iv });

export const ItemId = z.string().uuid();
export const ItemBody = z.object({ iv: Iv, ciphertext: b64(64 * 1024) });

export const RotateBody = VaultBody.extend({
  items: z.array(ItemBody.extend({ id: ItemId })).max(2000),
});

export const SuggestBody = z.object({
  name: z.string().trim().min(1).max(100),
  domain: z
    .string()
    .trim()
    .max(253)
    .regex(/^$|^[a-z0-9.-]+$/i),
  homeCountry: z.string().trim().min(2).max(40),
});
