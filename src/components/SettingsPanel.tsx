"use client";
import { useState, type FormEvent } from "react";
import { ApiError, api } from "@/lib/api";
import { KDF_ITERATIONS, deriveKeys, randomBytes, rewrapVaultKey, toB64 } from "@/lib/crypto";
import { useT } from "@/lib/i18n";
import type { Settings } from "@/lib/settings";
import type { EncryptedItem } from "@/lib/types";
import type { VaultSession } from "./App";
import { DownloadIcon } from "./icons";
import { Button, Field, Input, Modal, cx, inputCls } from "./ui";

export default function SettingsPanel(props: {
  settings: Settings;
  session: VaultSession;
  onSettings: (p: Partial<Settings>) => void;
  onSessionChange: (s: VaultSession) => void;
  onClose: () => void;
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
}) {
  const { settings, session } = props;
  const { t } = useT();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [next2, setNext2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    if (next.length < 12) return setMsg({ ok: false, text: t("pwTooShort") });
    if (next !== next2) return setMsg({ ok: false, text: t("pwMismatch") });
    setBusy(true);
    setMsg(null);
    try {
      const old = await deriveKeys(cur, session.salt, session.iterations);
      const salt = toB64(randomBytes(16));
      const fresh = await deriveKeys(next, salt, KDF_ITERATIONS);
      // Unwrapping with the old key also proves the current password locally.
      const wrapped = await rewrapVaultKey(session.wrapped, old.wrappingKey, fresh.wrappingKey);
      await props.guard(() =>
        api.post("/api/vault/password", {
          currentAuthKey: old.authKey,
          salt,
          iterations: KDF_ITERATIONS,
          authKey: fresh.authKey,
          ...wrapped,
        }),
      );
      props.onSessionChange({ ...session, wrappingKey: fresh.wrappingKey, wrapped, salt, iterations: KDF_ITERATIONS });
      setCur("");
      setNext("");
      setNext2("");
      setMsg({ ok: true, text: t("passwordChanged") });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : t("wrongPassword") });
    } finally {
      setBusy(false);
    }
  }

  async function exportBackup() {
    const { items } = await props.guard(() => api.get<{ items: EncryptedItem[] }>("/api/items"));
    const backup = {
      format: "account-vault-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      kdf: { algorithm: "PBKDF2-SHA256", salt: session.salt, iterations: session.iterations },
      vaultKey: { ...session.wrapped, algorithm: "AES-256-GCM (wrapped by HKDF-derived key)" },
      items,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `account-vault-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Modal title={t("settings")} onClose={props.onClose} closeLabel={t("close")}>
      <div className="flex flex-col divide-y divide-stone-200 dark:divide-stone-800">
        <section className="flex flex-col gap-4 p-5">
          <h3 className="text-sm font-semibold">{t("preferences")}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("language")}>
              {(id) => (
                <select id={id} className={inputCls} value={settings.lang} onChange={(e) => props.onSettings({ lang: e.target.value as Settings["lang"] })}>
                  <option value="zh">中文</option>
                  <option value="en">English</option>
                </select>
              )}
            </Field>
            <Field label={t("autoLock")}>
              {(id) => (
                <select id={id} className={inputCls} value={settings.autoLockMin} onChange={(e) => props.onSettings({ autoLockMin: Number(e.target.value) })}>
                  {[1, 3, 5, 10, 15, 30].map((m) => (
                    <option key={m} value={m}>
                      {t("minutes", { n: m })}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={t("homeCountry")} hint={t("homeCountryHint")}>
              {(id, desc) => (
                <Input
                  id={id}
                  aria-describedby={desc}
                  maxLength={40}
                  defaultValue={settings.homeCountry}
                  onBlur={(e) => e.target.value.trim() && props.onSettings({ homeCountry: e.target.value.trim() })}
                />
              )}
            </Field>
            <Field label={t("aiTagging")} hint={t("aiTaggingHint")}>
              {(id, desc) => (
                <div id={id} role="radiogroup" aria-describedby={desc} className="flex h-10 rounded-lg bg-stone-100 p-1 text-sm dark:bg-stone-800">
                  {[true, false].map((on) => (
                    <button
                      key={String(on)}
                      type="button"
                      role="radio"
                      aria-checked={settings.aiEnabled === on}
                      onClick={() => props.onSettings({ aiEnabled: on })}
                      className={cx(
                        "flex-1 rounded-md font-medium transition-colors duration-150",
                        settings.aiEnabled === on
                          ? "bg-white text-stone-900 shadow-[0_1px_2px_rgb(0_0_0/0.08)] dark:bg-stone-950 dark:text-stone-100"
                          : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200",
                      )}
                    >
                      {on ? t("on") : t("off")}
                    </button>
                  ))}
                </div>
              )}
            </Field>
          </div>
        </section>

        <form onSubmit={changePassword} className="flex flex-col gap-4 p-5">
          <h3 className="text-sm font-semibold">{t("changePassword")}</h3>
          <Field label={t("currentPassword")}>
            {(id) => <Input id={id} type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("newPassword")}>
              {(id) => <Input id={id} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
            </Field>
            <Field label={t("confirmPassword")}>
              {(id) => <Input id={id} type="password" autoComplete="new-password" value={next2} onChange={(e) => setNext2(e.target.value)} />}
            </Field>
          </div>
          {msg && (
            <p role={msg.ok ? "status" : "alert"} className={cx("text-sm", msg.ok ? "text-teal-800 dark:text-teal-300" : "text-red-700 dark:text-red-400")}>
              {msg.text}
            </p>
          )}
          <Button type="submit" variant="outline" className="self-start" disabled={busy || !cur || !next || !next2}>
            {busy ? t("deriving") : t("changePassword")}
          </Button>
        </form>

        <section className="flex flex-col gap-3 p-5">
          <h3 className="text-sm font-semibold">{t("backupTitle")}</h3>
          <p className="text-[13px] leading-relaxed text-stone-600 dark:text-stone-400">{t("exportHint")}</p>
          <Button variant="outline" className="self-start" onClick={exportBackup}>
            <DownloadIcon size={16} />
            {t("exportBackup")}
          </Button>
        </section>
      </div>
    </Modal>
  );
}
