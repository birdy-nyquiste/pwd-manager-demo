// Parse an "account-vault-import" JSON file into accounts. Runs in the
// browser; the accounts are then encrypted like any other save.
import { z } from "zod";
import { DIMENSIONS, DIMENSION_BY_ID, type AppliedTag, type DimensionId } from "./tags";
import { emptyAccount, type Account } from "./types";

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
