import "server-only";
import { z } from "zod";

const b64 = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/);

export const AuthKey = b64(64); // 32 bytes → 44 chars
export const Salt = b64(64);
export const Iv = b64(32);
export const WrappedKey = b64(128);

export const SetupBody = z.object({
  setupToken: z.string().min(1).max(256),
  salt: Salt,
  iterations: z.number().int().min(600_000).max(5_000_000),
  authKey: AuthKey,
  wrappedKey: WrappedKey,
  wrappedKeyIv: Iv,
});

export const UnlockBody = z.object({ authKey: AuthKey });

export const PasswordChangeBody = z.object({
  currentAuthKey: AuthKey,
  salt: Salt,
  iterations: z.number().int().min(600_000).max(5_000_000),
  authKey: AuthKey,
  wrappedKey: WrappedKey,
  wrappedKeyIv: Iv,
});

export const ItemBody = z.object({ iv: Iv, ciphertext: b64(256 * 1024) });

export const ItemId = z.string().uuid();

export const SuggestBody = z.object({
  name: z.string().trim().min(1).max(100),
  domain: z
    .string()
    .trim()
    .max(253)
    .regex(/^$|^[a-z0-9.-]+$/i),
  homeCountry: z.string().trim().min(2).max(40),
});
