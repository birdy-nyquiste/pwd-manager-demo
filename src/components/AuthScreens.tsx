"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { ApiError, api } from "@/lib/api";
import { KDF_ITERATIONS, createVaultKey, deriveKeys, estimateBits, randomBytes, toB64, unwrapVaultKey } from "@/lib/crypto";
import { useT } from "@/lib/i18n";
import type { Lang } from "@/lib/tags";
import { VaultMark } from "./icons";
import { Button, Field, Input, cx } from "./ui";
import type { VaultSession } from "./App";

function Shell({ children, lang, onLang }: { children: ReactNode; lang: Lang; onLang: (l: Lang) => void }) {
  const { t } = useT();
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-between">
          <VaultMark size={36} />
          <LangToggle lang={lang} onLang={onLang} />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{t("appName")}</h1>
        <p className="mt-2 mb-6 text-sm leading-relaxed text-pretty text-stone-600 dark:text-stone-400">{t("tagline")}</p>
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:border-stone-800 dark:bg-stone-900">
          {children}
        </div>
      </div>
    </main>
  );
}

export function LangToggle({ lang, onLang }: { lang: Lang; onLang: (l: Lang) => void }) {
  return (
    <div role="group" aria-label="Language / 语言" className="flex shrink-0 overflow-hidden rounded-lg border border-stone-300 text-xs dark:border-stone-700">
      {(["zh", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => onLang(l)}
          aria-pressed={lang === l}
          className={cx(
            "h-7 px-2.5 font-medium transition-colors",
            lang === l ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900" : "text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800",
          )}
        >
          {l === "zh" ? "中文" : "EN"}
        </button>
      ))}
    </div>
  );
}

export function SetupScreen({
  setupConfigured,
  onDone,
  lang,
  onLang,
}: {
  setupConfigured: boolean;
  onDone: (s: VaultSession) => void;
  lang: Lang;
  onLang: (l: Lang) => void;
}) {
  const { t } = useT();
  const [token, setToken] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const bits = estimateBits(pw);
  const level = bits >= 80 ? "strong" : bits >= 55 ? "fair" : "weak";
  const tooShort = pw.length > 0 && pw.length < 12;
  const mismatch = pw2.length > 0 && pw !== pw2;
  const canSubmit = setupConfigured && token && pw.length >= 12 && pw === pw2 && ack && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setErr("");
    try {
      const salt = toB64(randomBytes(16));
      const { wrappingKey, authKey } = await deriveKeys(pw, salt, KDF_ITERATIONS);
      const { vaultKey, wrappedKey, wrappedKeyIv } = await createVaultKey(wrappingKey);
      await api.post("/api/vault/setup", { setupToken: token, salt, iterations: KDF_ITERATIONS, authKey, wrappedKey, wrappedKeyIv });
      setPw("");
      setPw2("");
      onDone({ vaultKey, wrappingKey, wrapped: { wrappedKey, wrappedKeyIv }, salt, iterations: KDF_ITERATIONS });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t("genericError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell lang={lang} onLang={onLang}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 className="text-base font-semibold">{t("setupTitle")}</h2>
        {!setupConfigured && (
          <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm leading-relaxed text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
            {t("setupNotConfigured")}
          </p>
        )}
        <Field label={t("setupToken")} hint={t("setupTokenHint")}>
          {(id) => <Input id={id} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />}
        </Field>
        <Field label={t("masterPassword")} error={tooShort ? t("pwTooShort") : undefined}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />}
        </Field>
        {pw && (
          <div className="-mt-2 flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400" aria-label={`${t("strength")}: ${t(level)}`}>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
              <div
                className={cx(
                  "h-full transition-all",
                  level === "strong" ? "w-full bg-teal-600" : level === "fair" ? "w-2/3 bg-amber-500" : "w-1/3 bg-red-500",
                )}
              />
            </div>
            <span className="w-16 text-right">{t(level)}</span>
          </div>
        )}
        <Field label={t("confirmPassword")} error={mismatch ? t("pwMismatch") : undefined}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />}
        </Field>
        <div className="rounded-lg bg-red-50 p-3.5 text-sm leading-relaxed text-red-900 dark:bg-red-950/50 dark:text-red-200">
          <p>{t("noRecoveryWarning")}</p>
          <label className="mt-2.5 flex items-start gap-2 font-medium">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
            {t("understand")}
          </label>
        </div>
        {err && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {err}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={!canSubmit}>
          {busy ? t("deriving") : t("createVault")}
        </Button>
      </form>
    </Shell>
  );
}

export function UnlockScreen({
  salt,
  iterations,
  notice,
  onDone,
  lang,
  onLang,
}: {
  salt: string;
  iterations: number;
  notice?: string;
  onDone: (s: VaultSession) => void;
  lang: Lang;
  onLang: (l: Lang) => void;
}) {
  const { t } = useT();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pw || busy) return;
    setBusy(true);
    setErr("");
    try {
      const { wrappingKey, authKey } = await deriveKeys(pw, salt, iterations);
      const wrapped = await api.post<{ wrappedKey: string; wrappedKeyIv: string }>("/api/auth/unlock", { authKey });
      const vaultKey = await unwrapVaultKey(wrapped, wrappingKey);
      setPw("");
      onDone({ vaultKey, wrappingKey, wrapped, salt, iterations });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setErr(t("wrongPassword"));
      else setErr(e instanceof ApiError ? e.message : t("genericError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell lang={lang} onLang={onLang}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 className="text-base font-semibold">{t("unlockTitle")}</h2>
        {notice && (
          <p role="status" className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700 dark:bg-stone-800 dark:text-stone-300">
            {notice}
          </p>
        )}
        <Field label={t("masterPassword")} error={err || undefined}>
          {(id) => (
            <Input id={id} type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          )}
        </Field>
        <Button type="submit" variant="primary" disabled={!pw || busy}>
          {busy ? t("deriving") : t("unlock")}
        </Button>
      </form>
    </Shell>
  );
}
