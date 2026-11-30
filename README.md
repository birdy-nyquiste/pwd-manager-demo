# Account Vault (pwd-manager-demo)

A single-owner, zero-knowledge account manager with multi-dimension tags and AI tag suggestions. Built with Next.js and deployed on Vercel.

> Demo software. It has not been independently security-audited.

## Accounts and security model

Anyone can sign up with an email address. There are two separate things:

- **Email + 6-digit code** proves who you are (Better Auth, codes sent by Resend). It gives access to your encrypted vault, never to its contents.
- **A phrase** you memorize unlocks the vault and creates the encryption key, in your browser. It is never sent anywhere and cannot be recovered.

Key hierarchy:

```
phrase ──NFKC + trim──▶ Argon2id (64 MiB, 3 passes, per-user salt) ──▶ HKDF-SHA256 ──▶ wrapping key
wrapping key ──AES-GCM wrap──▶ random 256-bit vault key ──AES-256-GCM (AAD = user:item)──▶ each account
```

- The server stores each user's salt, KDF settings and wrapped vault key, plus ciphertext. A wrong phrase is detected in the browser when unwrapping fails.
- Changing the phrase always rotates fully: a new vault key, every account re-encrypted, swapped on the server in one transaction.
- Sessions last 30 days per browser; the vault auto-locks after idle time and the keys live in memory only.
- Nonce-based Content Security Policy (with `wasm-unsafe-eval` for Argon2), HSTS, no framing, Origin checks on every state-changing route.
- Limits: 5 code requests per IP and 3 per address per 10 minutes, 5 tries per code, codes expire after 10 minutes, 50 AI suggestions per user per day.
- AI tagging sends only an account's name, website domain and the user's home country to Claude.

## Importing

Settings → Import accounts reads, in the browser:

- **Chrome / Google Password Manager** CSV (`name,url,username,password[,note]`)
- **Apple Passwords / Safari** CSV (`Title,URL,Username,Password,Notes,OTPAuth`)
- **Account Vault** JSON (`format: "account-vault-import"`, see `samples/mock-accounts.json`)

Columns are matched by name. Entries already in the vault (same site and login) and entries without a password are skipped. One-time-code secrets are not imported. Known services are tagged from the built-in list; nothing is sent to AI. Sample files live in `samples/`.

## Tag dimensions

| Dimension | Question | Select | Set by |
|---|---|---|---|
| Service type | What is it? | one | AI / lookup |
| Risk tier | What if someone breaks in? | one | AI / lookup |
| Money exposure | How can it cost me money? | many | AI / lookup / rules |
| Space | Whose account is it? | one | you |
| Lifecycle | How alive is it? | one | you (pre-filled from Last used) |
| Sign-in protection | How is it locked? | one | you |
| Region | Domestic or international? | one | AI / lookup |

Plus free-form custom tags. The taxonomy lives in `src/lib/tags.ts`.

## Run locally

```bash
cp .env.example .env.local   # set DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL
npm install
npm run build && npm start
```

Tables are created automatically on the first request. Without `RESEND_API_KEY`, sign-in codes are printed to the server log on your machine (never on Vercel).

## Deploy

1. Add Neon Postgres from the Vercel Marketplace (sets `DATABASE_URL`) and Resend (verify a sending domain).
2. Set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `RESEND_API_KEY`, `EMAIL_FROM` and, optionally, `ANTHROPIC_API_KEY`.
3. Turn off Vercel Authentication for production so the public can reach the sign-in page.
4. Deploy.
