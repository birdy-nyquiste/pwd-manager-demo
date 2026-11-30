import type { AppliedTag } from "./tags";

export type SubscriptionCycle = "" | "weekly" | "monthly" | "quarterly" | "yearly";

/** One account. The whole object is encrypted in the browser before it is stored. */
export type Account = {
  id: string;
  // Core
  name: string;
  website: string;
  loginId: string;
  password: string;
  // Identity & recovery
  accountNumber: string;
  recoveryEmailId: string | null; // id of another account in the vault
  recoveryPhone: string;
  signInWithId: string | null; // id of another account (SSO provider)
  recoveryCodes: string;
  // Money
  paymentLabel: string; // a label like "Visa ••6411", never a full card number
  subscription: { amount: string; currency: string; cycle: SubscriptionCycle; nextRenewal: string };
  // History
  passwordChangedAt: string;
  lastUsedAt: string;
  // Notes
  notes: string;
  // Tags
  tags: AppliedTag[];
  customTags: string[];
  // System
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
};

export function emptyAccount(id: string): Account {
  const now = new Date().toISOString();
  return {
    id,
    name: "",
    website: "",
    loginId: "",
    password: "",
    accountNumber: "",
    recoveryEmailId: null,
    recoveryPhone: "",
    signInWithId: null,
    recoveryCodes: "",
    paymentLabel: "",
    subscription: { amount: "", currency: "CNY", cycle: "", nextRenewal: "" },
    passwordChangedAt: "",
    lastUsedAt: "",
    notes: "",
    tags: [],
    customTags: [],
    favorite: false,
    createdAt: now,
    updatedAt: now,
  };
}

/** Encrypted row as stored on the server. */
export type EncryptedItem = { id: string; iv: string; ciphertext: string; updatedAt: string };

/** Extract a bare hostname from whatever the user typed in the website field. */
export function domainOf(website: string): string {
  const raw = website.trim().toLowerCase();
  if (!raw) return "";
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return url.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
