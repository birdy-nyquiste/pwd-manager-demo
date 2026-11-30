"use client";
import type { Lang } from "./tags";

// Per-browser conveniences only. Nothing secret is stored here.
export type Settings = { lang: Lang; autoLockMin: number; homeCountry: string; aiEnabled: boolean };

const KEY = "account-vault-settings";

export function defaultSettings(): Settings {
  const zh = typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("zh");
  return { lang: zh ? "zh" : "en", autoLockMin: 5, homeCountry: zh ? "China" : "United States", aiEnabled: true };
}

export function loadSettings(): Settings {
  const base = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const s = JSON.parse(raw) as Partial<Settings>;
    return {
      lang: s.lang === "zh" || s.lang === "en" ? s.lang : base.lang,
      autoLockMin: typeof s.autoLockMin === "number" && s.autoLockMin >= 1 && s.autoLockMin <= 60 ? s.autoLockMin : base.autoLockMin,
      homeCountry: typeof s.homeCountry === "string" && s.homeCountry.trim() ? s.homeCountry.slice(0, 40) : base.homeCountry,
      aiEnabled: typeof s.aiEnabled === "boolean" ? s.aiEnabled : base.aiEnabled,
    };
  } catch {
    return base;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings last for this page only */
  }
}

export function isChina(country: string) {
  return /^(china|cn|中国|中国大陆|prc)$/i.test(country.trim());
}
