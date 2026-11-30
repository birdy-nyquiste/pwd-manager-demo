import "server-only";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { emailOTP } from "better-auth/plugins";
import { after } from "next/server";
import { VAULT_SCHEMA, pool } from "./db";
import { sendCodeEmail } from "./email";
import { rateLimit } from "./security";

function origins(): string[] {
  const list = [process.env.BETTER_AUTH_URL];
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) list.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (process.env.VERCEL_URL) list.push(`https://${process.env.VERCEL_URL}`);
  return list.filter((x): x is string => Boolean(x));
}

const options = {
  database: pool(),
  baseURL: process.env.BETTER_AUTH_URL ?? origins()[0],
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: origins(),
  session: {
    expiresIn: 60 * 60 * 24 * 30, // stay signed in for 30 days
    updateAge: 60 * 60 * 24, // refresh the expiry at most once a day
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 30,
  },
  advanced: {
    cookiePrefix: "vault",
    useSecureCookies: process.env.NODE_ENV === "production",
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 10 * 60,
      allowedAttempts: 5,
      storeOTP: "hashed",
      rateLimit: { window: 10 * 60, max: 5 }, // per IP, on the send route
      async sendVerificationOTP({ email, otp }) {
        // Per-address cap. Over the cap we silently skip sending, so the
        // response never reveals anything about the address.
        const allowed =
          (await rateLimit(`otp:email:${email.toLowerCase()}`, 3, 10 * 60_000)) &&
          (await rateLimit(`otp:email-day:${email.toLowerCase()}`, 10, 24 * 60 * 60_000));
        if (!allowed) return;
        // Send after the response so timing doesn't reveal whether the address exists.
        after(() => sendCodeEmail(email, otp));
      },
    }),
  ],
} satisfies BetterAuthOptions;

export const auth = betterAuth(options);

declare global {
  var __vaultReady: Promise<void> | undefined;
}

/**
 * Create or update every table once per server instance. An advisory lock
 * keeps two cold starts from migrating at the same time.
 */
export function ready(): Promise<void> {
  if (!globalThis.__vaultReady) {
    globalThis.__vaultReady = (async () => {
      const client = await pool().connect();
      try {
        await client.query("SELECT pg_advisory_lock(727384)");
        const { runMigrations } = await getMigrations(options);
        await runMigrations();
        await client.query(VAULT_SCHEMA);
      } finally {
        await client.query("SELECT pg_advisory_unlock(727384)").catch(() => {});
        client.release();
      }
    })();
    globalThis.__vaultReady.catch(() => (globalThis.__vaultReady = undefined));
  }
  return globalThis.__vaultReady;
}
