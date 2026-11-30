// Parse an "account-vault-import" JSON file into accounts. Runs in the
// browser; the accounts are then encrypted like any other save.
import { z } from "zod";
import { csvRecords } from "./csv";
import { DIMENSIONS, DIMENSION_BY_ID, type AppliedTag, type DimensionId } from "./tags";
import { domainOf, emptyAccount, type Account } from "./types";

const str = (max: number) => z.string().max(max).optional().default("");

const ImportedAccount = z.object({
  ref: z.string().max(60).optional(),
  name: z.string().trim().min(1).max(100),
  website: str(300),
  loginId: str(300),
  password: str(1000),
  accountNumber: str(200),
  recoveryEmailRef: z.string().max(60).optional(),
  signInWithRef: z.string().max(60).optional(),
  recoveryPhone: str(60),
  recoveryCodes: str(2000),
  paymentLabel: str(40),
  subscription: z
    .object({
      amount: str(20),
      currency: str(5),
      cycle: z.enum(["", "weekly", "monthly", "quarterly", "yearly"]).optional().default(""),
      nextRenewal: str(10),
    })
    .optional(),
  passwordChangedAt: str(10),
  lastUsedAt: str(10),
  notes: str(10_000),
  favorite: z.boolean().optional().default(false),
  tags: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional().default({}),
  customTags: z.array(z.string().trim().min(1).max(30)).max(20).optional().default([]),
});

const ImportFile = z.object({
  format: z.literal("account-vault-import"),
  version: z.literal(1),
  accounts: z.array(ImportedAccount).min(1).max(2000),
});

/** Parse and validate; unknown tag values are dropped rather than failing the import. */
export function parseImport(text: string): Account[] {
  const file = ImportFile.parse(JSON.parse(text));
  const ids = new Map<string, string>();
  for (const a of file.accounts) if (a.ref) ids.set(a.ref, crypto.randomUUID());

  return file.accounts.map((a) => {
    const id = (a.ref && ids.get(a.ref)) || crypto.randomUUID();
    const tags: AppliedTag[] = [];
    for (const [dim, raw] of Object.entries(a.tags)) {
      const d = DIMENSION_BY_ID[dim as DimensionId];
      if (!d) continue;
      const values = (Array.isArray(raw) ? raw : [raw]).filter((v) => d.values.some((x) => x.id === v));
      for (const value of d.select === "one" ? values.slice(0, 1) : values) tags.push({ dim: d.id, value, source: "user" });
    }
    tags.sort((x, y) => DIMENSIONS.findIndex((d) => d.id === x.dim) - DIMENSIONS.findIndex((d) => d.id === y.dim));
    const base = emptyAccount(id);
    return {
      ...base,
      name: a.name,
      website: a.website,
      loginId: a.loginId,
      password: a.password,
      accountNumber: a.accountNumber,
      recoveryEmailId: (a.recoveryEmailRef && ids.get(a.recoveryEmailRef)) || null,
      signInWithId: (a.signInWithRef && ids.get(a.signInWithRef)) || null,
      recoveryPhone: a.recoveryPhone,
      recoveryCodes: a.recoveryCodes,
      paymentLabel: a.paymentLabel,
      subscription: a.subscription
        ? { amount: a.subscription.amount, currency: a.subscription.currency || "CNY", cycle: a.subscription.cycle, nextRenewal: a.subscription.nextRenewal }
        : base.subscription,
      passwordChangedAt: a.passwordChangedAt,
      lastUsedAt: a.lastUsedAt,
      notes: a.notes,
      favorite: a.favorite,
      tags,
      customTags: Array.from(new Set(a.customTags)),
    };
  });
}

// ---------------------------------------------------------------------------
// Imports from other password managers (CSV exports)

export type ImportSource = "vault" | "chrome" | "apple";

export type ImportPlan = {
  source: ImportSource;
  /** Accounts that will be added. */
  accounts: Account[];
  /** Entries already in the vault (same website and login). */
  duplicates: number;
  /** Entries without a password, or without a website and name. */
  unusable: number;
  /** Entries that had a one-time-code secret, which is not imported. */
  otpDropped: number;
};

type Row = { title: string; url: string; username: string; password: string; notes: string; otp: string };

/** Columns are matched by name, so reordered or extra columns still work. */
function detectCsv(headers: string[]): { source: ImportSource; pick: (r: Record<string, string>) => Row } | null {
  const has = (...names: string[]) => names.every((n) => headers.includes(n));
  // Apple Passwords / Safari: Title,URL,Username,Password,Notes,OTPAuth
  if (has("title", "url", "username", "password")) {
    return {
      source: "apple",
      pick: (r) => ({
        title: r.title ?? "",
        url: r.url ?? "",
        username: r.username ?? "",
        password: r.password ?? "",
        notes: r.notes ?? "",
        otp: r.otpauth ?? r["otpauth url"] ?? "",
      }),
    };
  }
  // Chrome / Google Password Manager: name,url,username,password[,note]
  if (has("url", "username", "password")) {
    return {
      source: "chrome",
      pick: (r) => ({ title: r.name ?? "", url: r.url ?? "", username: r.username ?? "", password: r.password ?? "", notes: r.note ?? "", otp: "" }),
    };
  }
  return null;
}

/** Website and display name for a saved URL, including Android app entries. */
function siteOf(rawUrl: string): { website: string; host: string; androidApp: string } {
  const url = rawUrl.trim();
  const android = url.match(/^android:\/\/[^@]*@([a-z0-9_.]+)/i);
  if (android) return { website: "", host: "", androidApp: android[1] };
  try {
    const u = new URL(url.includes("://") ? url : `https://${url}`);
    const host = u.hostname.replace(/^www\./, "");
    return { website: host, host, androidApp: "" };
  } catch {
    return { website: url.slice(0, 300), host: "", androidApp: "" };
  }
}

/** Apple titles look like "github.com (birdy)"; drop the login suffix. */
function cleanTitle(title: string, username: string): string {
  const t = title.trim();
  const suffix = ` (${username.trim()})`;
  return username && t.endsWith(suffix) ? t.slice(0, -suffix.length) : t;
}

const dupKey = (website: string, login: string) => `${website.toLowerCase()}|${login.trim().toLowerCase()}`;

/**
 * Turn any supported file into an import plan. `existing` is used to skip
 * logins already in the vault; `tagger` may suggest tags for known services.
 */
export function planImport(
  fileName: string,
  text: string,
  existing: Account[],
  tagger: (name: string, domain: string) => AppliedTag[],
): ImportPlan {
  const trimmed = text.replace(/^﻿/, "").trimStart();
  const seen = new Set(existing.map((a) => dupKey(domainOf(a.website) || a.website, a.loginId)));

  if (trimmed.startsWith("{")) {
    const accounts = parseImport(trimmed);
    return { source: "vault", accounts, duplicates: 0, unusable: 0, otpDropped: 0 };
  }

  const { headers, records } = csvRecords(trimmed);
  const format = detectCsv(headers);
  if (!format) throw new Error(`Unrecognized file: ${fileName}`);

  const accounts: Account[] = [];
  let duplicates = 0;
  let unusable = 0;
  let otpDropped = 0;
  for (const rec of records) {
    const r = format.pick(rec);
    const { website, host, androidApp } = siteOf(r.url);
    const name = (cleanTitle(r.title, r.username) || host || androidApp || r.url.trim()).slice(0, 100);
    if (!r.password || !name) {
      unusable++;
      continue;
    }
    const key = dupKey(host || website, r.username);
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);

    const notes: string[] = [];
    if (r.notes) notes.push(r.notes);
    if (androidApp) notes.push(`Android app: ${androidApp}`);
    const tags = tagger(name, host).filter((t) => t.dim !== "signin");
    if (r.otp) {
      otpDropped++;
      notes.push("This account had one-time codes in Apple Passwords. They were not imported; keep them in your authenticator.");
      tags.push({ dim: "signin", value: "authenticator", source: "rule" });
    }
    const base = emptyAccount(crypto.randomUUID());
    accounts.push({
      ...base,
      name,
      website,
      loginId: r.username.trim(),
      password: r.password,
      notes: notes.join("\n\n").slice(0, 10_000),
      tags,
      customTags: [format.source === "apple" ? "from-apple" : "from-chrome"],
    });
  }
  if (accounts.length > 2000) throw new Error("Too many entries");
  return { source: format.source, accounts, duplicates, unusable, otpDropped };
}
