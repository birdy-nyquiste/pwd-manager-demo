"use client";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ApiError, api } from "@/lib/api";
import { MIN_PHRASE_BITS, estimateBits } from "@/lib/crypto";
import { useT } from "@/lib/i18n";
import type { Settings } from "@/lib/settings";
import { planImport, type ImportPlan } from "@/lib/importer";
import { suggestLocal } from "@/lib/known-services";
import { isChina } from "@/lib/settings";
import { SUGGESTABLE_DIMENSIONS, type AppliedTag } from "@/lib/tags";
import type { Account, EncryptedItem } from "@/lib/types";
import type { VaultSession } from "./App";
import { NewPhraseFields } from "./AuthScreens";
import { DownloadIcon, PlusIcon } from "./icons";
import { Button, Field, Modal, cx, inputCls, Input } from "./ui";

export default function SettingsPanel(props: {
  settings: Settings;
  session: VaultSession;
  accounts: Account[];
  accountCount: number;
  onSettings: (p: Partial<Settings>) => void;
  onSignOut: () => void;
  onChangePhrase: (current: string, next: string) => Promise<"ok" | "wrong">;
  onImport: (list: Account[], onProgress: (done: number) => void) => Promise<void>;
  onClose: () => void;
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
}) {
  const { settings, session } = props;
  const { t } = useT();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [next2, setNext2] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function changePhrase(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (estimateBits(next) < MIN_PHRASE_BITS || next !== next2 || !cur) return;
    setBusy(true);
    setMsg(null);
    try {
      const result = await props.onChangePhrase(cur, next);
      if (result === "wrong") {
        setMsg({ ok: false, text: t("wrongPhrase") });
      } else {
        setCur("");
        setNext("");
        setNext2("");
        setTried(false);
        setMsg({ ok: true, text: t("phraseChanged") });
      }
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : t("genericError") });
    } finally {
      setBusy(false);
    }
  }

  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ImportPlan | null>(null);
  const [importState, setImportState] = useState<{ done: number; total: number; finished: boolean } | null>(null);
  const [importErr, setImportErr] = useState("");

  async function pickFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    setImportErr("");
    setImportState(null);
    if (!f) return;
    // Known services get tags from the built-in list; nothing is sent to AI.
    const tagger = (name: string, domain: string): AppliedTag[] => {
      const s = suggestLocal(name, domain, isChina(settings.homeCountry));
      if (!s) return [];
      return SUGGESTABLE_DIMENSIONS.flatMap((dim) => (s[dim] ?? []).map((value) => ({ dim, value, source: "rule" as const })));
    };
    try {
      setPending(planImport(f.name, await f.text(), props.accounts, tagger));
    } catch {
      setPending(null);
      setImportErr(t("importInvalid"));
    }
  }

  async function runImport() {
    if (!pending || !pending.accounts.length) return;
    const total = pending.accounts.length;
    setImportState({ done: 0, total, finished: false });
    try {
      await props.onImport(pending.accounts, (done) => setImportState({ done, total, finished: false }));
      setImportState({ done: total, total, finished: true });
      setPending(null);
    } catch (e) {
      setImportErr(e instanceof ApiError ? e.message : t("genericError"));
      setImportState(null);
    }
  }

  async function exportBackup() {
    const { items } = await props.guard(() => api.get<{ items: EncryptedItem[] }>("/api/items"));
    const backup = {
      format: "account-vault-backup",
      version: 2,
      exportedAt: new Date().toISOString(),
      userId: session.user.id,
      kdf: session.meta.kdf,
      vaultKey: { wrappedKey: session.meta.wrappedKey, wrappedKeyIv: session.meta.wrappedKeyIv, algorithm: "AES-256-GCM, wrapped by an Argon2id + HKDF key" },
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

        <form onSubmit={changePhrase} className="flex flex-col gap-4 p-5" autoComplete="off">
          <div>
            <h3 className="text-sm font-semibold">{t("changePhrase")}</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-stone-600 dark:text-stone-400">{t("changePhraseBody")}</p>
          </div>
          <Field label={t("currentPhrase")}>
            {(id) => <Input id={id} type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />}
          </Field>
          <NewPhraseFields label={t("newPhrase")} phrase={next} setPhrase={setNext} confirm={next2} setConfirm={setNext2} showErrors={tried} />
          {busy && (
            <p role="status" className="text-sm text-stone-600 dark:text-stone-400">
              {t("rotating", { n: props.accountCount })}
            </p>
          )}
          {msg && (
            <p role={msg.ok ? "status" : "alert"} className={cx("text-sm", msg.ok ? "text-teal-800 dark:text-teal-300" : "text-red-700 dark:text-red-400")}>
              {msg.text}
            </p>
          )}
          <Button type="submit" variant="outline" className="self-start" disabled={busy || !cur || !next || !next2}>
            {busy ? t("deriving") : t("changePhrase")}
          </Button>
        </form>

        <section className="flex flex-col gap-3 p-5">
          <h3 className="text-sm font-semibold">{t("importTitle")}</h3>
          <p className="text-[13px] leading-relaxed text-stone-600 dark:text-stone-400">{t("importHint")}</p>
          <details className="group text-[13px] text-stone-600 dark:text-stone-400">
            <summary className="w-fit cursor-pointer font-medium text-teal-700 hover:underline dark:text-teal-400">{t("importHow")}</summary>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 leading-relaxed">
              <li>{t("importHowChrome")}</li>
              <li>{t("importHowApple")}</li>
            </ul>
          </details>
          <input ref={fileRef} type="file" accept=".csv,.json,text/csv,application/json" className="sr-only" tabIndex={-1} onChange={pickFile} />
          {pending && !importState && (
            <div role="status" className="flex flex-col gap-1.5 rounded-lg bg-stone-100 p-3 text-[13px] leading-relaxed text-stone-700 dark:bg-stone-800 dark:text-stone-300">
              <p className="font-medium text-stone-900 dark:text-stone-100">
                {pending.accounts.length
                  ? t("importReady", {
                      n: pending.accounts.length,
                      source: t(pending.source === "chrome" ? "srcChrome" : pending.source === "apple" ? "srcApple" : "srcVault"),
                    })
                  : t("importNothing")}
              </p>
              {pending.duplicates > 0 && <p>{t("importDup", { n: pending.duplicates })}</p>}
              {pending.unusable > 0 && <p>{t("importBad", { n: pending.unusable })}</p>}
              {pending.otpDropped > 0 && <p>{t("importOtp", { n: pending.otpDropped })}</p>}
            </div>
          )}
          {pending && pending.source !== "vault" && (
            <p className="rounded-lg bg-amber-50 p-3 text-[13px] leading-relaxed text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              {t("importDeleteFile")}
            </p>
          )}
          {importState && (
            <p role="status" className="tabular text-sm text-stone-700 dark:text-stone-300">
              {importState.finished ? t("imported", { n: importState.total }) : t("importing", { done: importState.done, n: importState.total })}
            </p>
          )}
          {importErr && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {importErr}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={Boolean(importState && !importState.finished)}>
              {t("chooseFile")}
            </Button>
            {pending && pending.accounts.length > 0 && !importState && (
              <Button variant="primary" onClick={runImport}>
                <PlusIcon size={16} />
                {t("importStart", { n: pending.accounts.length })}
              </Button>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-3 p-5">
          <h3 className="text-sm font-semibold">{t("backupTitle")}</h3>
          <p className="text-[13px] leading-relaxed text-stone-600 dark:text-stone-400">{t("exportHint")}</p>
          <Button variant="outline" className="self-start" onClick={exportBackup}>
            <DownloadIcon size={16} />
            {t("exportBackup")}
          </Button>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">{t("account")}</h3>
            <p className="truncate text-[13px] text-stone-600 dark:text-stone-400">{session.user.email}</p>
          </div>
          <Button variant="outline" onClick={props.onSignOut}>
            {t("signOut")}
          </Button>
        </section>
      </div>
    </Modal>
  );
}
