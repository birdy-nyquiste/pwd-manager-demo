# Account Vault (pwd-manager-demo)

A single-owner, zero-knowledge account manager with multi-dimension tags and AI tag suggestions. Built with Next.js and deployed on Vercel.

> Demo software. It has not been independently security-audited.

## Security model

- The master password never leaves the browser. PBKDF2-SHA256 (600k iterations) derives a master key, and HKDF splits it into a wrapping key (kept in memory) and an auth key (the server stores only its SHA-256 hash).
- A random AES-256-GCM vault key encrypts every account, with the item id bound as additional authenticated data. The server stores the vault key only in wrapped form.
- The database holds ciphertext, the KDF salt and the auth-key hash, nothing readable.
- Vault creation needs a `SETUP_TOKEN`. Sessions are `httpOnly`, `Secure`, `SameSite=Strict` cookies with a 30-minute sliding expiry. The client auto-locks after idle time.
- Nonce-based Content Security Policy, HSTS, no framing, Origin checks on every state-changing route, and Postgres-backed rate limits on unlock, setup and AI calls.
- AI tagging sends only the account name, website domain and home country to Claude. Passwords, login IDs, numbers and notes are never sent. Well-known services are tagged by a local lookup table without any network call.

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
cp .env.example .env.local   # fill in DATABASE_URL and SETUP_TOKEN
npm install
npm run build && npm start
```

The schema is created automatically on first request.

## Deploy

1. Create a Vercel project and add a Neon Postgres database from Storage (sets `DATABASE_URL`).
2. Add `SETUP_TOKEN` and, optionally, `ANTHROPIC_API_KEY` as environment variables.
3. Deploy, open the site, and create the vault with the setup token.
