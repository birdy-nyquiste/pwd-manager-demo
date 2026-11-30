"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { MIN_PHRASE_BITS, estimateBits } from "@/lib/crypto";
import { useT } from "@/lib/i18n";
import type { Lang } from "@/lib/tags";
import { generatePhrase } from "@/lib/words";
import { ArrowLeftIcon, DiceIcon, EyeIcon, EyeOffIcon, VaultMark } from "./icons";
import { Button, Field, Input, cx } from "./ui";

export function Shell({ children, lang, onLang }: { children: ReactNode; lang: Lang; onLang: (l: Lang) => void }) {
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

function Alert({ children, tone = "error" }: { children: ReactNode; tone?: "error" | "info" }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "rounded-lg p-3 text-sm leading-relaxed",
        tone === "error" ? "bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-200" : "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300",
      )}
    >
      {children}
    </p>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_AFTER = 60;

/** Email → 6-digit code. Creates the account on first sign-in. */
export function SignInScreen({ notice, onSignedIn, lang, onLang }: { notice?: string; onSignedIn: () => void; lang: Lang; onLang: (l: Lang) => void }) {
  const { t } = useT();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState(notice ?? "");
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const addr = email.trim().toLowerCase();
    if (!EMAIL_RE.test(addr)) return setErr(t("emailInvalid"));
    setBusy(true);
    setErr("");
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email: addr, type: "sign-in" });
    setBusy(false);
    if (error) return setErr(error.status === 429 ? t("rateLimited") : t("genericError"));
    if (step === "code") setInfo(t("codeSent"));
    else setInfo("");
    setStep("code");
    setCode("");
    setWait(RESEND_AFTER);
    requestAnimationFrame(() => codeRef.current?.focus());
  }

  async function verify(e?: FormEvent) {
    e?.preventDefault();
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setErr("");
    const { error } = await authClient.signIn.emailOtp({ email: email.trim().toLowerCase(), otp: code });
    setBusy(false);
    if (error) {
      setCode("");
      if (error.status === 429) return setErr(t("rateLimited"));
      return setErr(error.code === "TOO_MANY_ATTEMPTS" ? t("codeTooMany") : t("codeWrong"));
    }
    onSignedIn();
  }

  if (step === "code") {
    return (
      <Shell lang={lang} onLang={onLang}>
        <form onSubmit={verify} className="flex flex-col gap-4">
          <div>
            <h2 className="text-base font-semibold">{t("codeTitle")}</h2>
            <p className="mt-1 text-sm leading-relaxed text-pretty text-stone-600 dark:text-stone-400">
              {t("codeBody", { email: email.trim().toLowerCase() })}
            </p>
          </div>
          {info && <Alert tone="info">{info}</Alert>}
          <Field label={t("code")} error={err || undefined}>
            {(id, desc) => (
              <Input
                ref={codeRef}
                id={id}
                aria-describedby={desc}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                className="tabular h-12 text-center font-mono text-xl tracking-[0.5em]"
                value={code}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                  setCode(v);
                  setErr("");
                }}
              />
            )}
          </Field>
          <Button type="submit" variant="primary" disabled={code.length !== 6 || busy}>
            {busy ? t("verifying") : t("verify")}
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <button
              type="button"
              className="inline-flex items-center gap-1 text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
              onClick={() => {
                setStep("email");
                setErr("");
                setInfo("");
              }}
            >
              <ArrowLeftIcon size={14} />
              {t("otherEmail")}
            </button>
            <button
              type="button"
              disabled={wait > 0 || busy}
              onClick={() => send()}
              className="tabular font-medium text-teal-700 hover:underline disabled:text-stone-400 disabled:no-underline dark:text-teal-400 dark:disabled:text-stone-500"
            >
              {wait > 0 ? t("resendIn", { s: wait }) : t("resend")}
            </button>
          </div>
        </form>
      </Shell>
    );
  }

  return (
    <Shell lang={lang} onLang={onLang}>
      <form onSubmit={send} className="flex flex-col gap-4" noValidate>
        <div>
          <h2 className="text-base font-semibold">{t("signInTitle")}</h2>
          <p className="mt-1 text-sm leading-relaxed text-pretty text-stone-600 dark:text-stone-400">{t("signInBody")}</p>
        </div>
        {info && <Alert tone="info">{info}</Alert>}
        <Field label={t("email")} error={err || undefined}>
          {(id, desc) => (
            <Input
              id={id}
              type="email"
              aria-describedby={desc}
              autoComplete="email"
              autoFocus
              placeholder={t("emailPh")}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setErr("");
              }}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" disabled={!email.trim() || busy}>
          {busy ? t("sending") : t("sendCode")}
        </Button>
      </form>
    </Shell>
  );
}

function StrengthMeter({ phrase }: { phrase: string }) {
  const { t } = useT();
  if (!phrase) return null;
  const bits = estimateBits(phrase);
  const level = bits >= 64 ? "strong" : bits >= MIN_PHRASE_BITS ? "fair" : "weak";
  return (
    <div className="-mt-2 flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400" aria-label={`${t("strength")}: ${t(level)}`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
        <div
          className={cx(
            "h-full transition-all duration-200",
            level === "strong" ? "w-full bg-teal-600" : level === "fair" ? "w-2/3 bg-amber-500" : "w-1/4 bg-red-500",
          )}
        />
      </div>
      <span className="w-12 text-right">{t(level)}</span>
    </div>
  );
}

function PhraseInput({
  id,
  value,
  onChange,
  show,
  onToggle,
  autoComplete,
  describedBy,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle?: () => void;
  autoComplete: string;
  describedBy?: string;
  autoFocus?: boolean;
}) {
  const { t } = useT();
  return (
    <div className="flex h-10 w-full items-stretch overflow-hidden rounded-lg border border-stone-300 bg-white transition-colors hover:border-stone-400 focus-within:border-teal-600 focus-within:ring-3 focus-within:ring-teal-600/15 dark:border-stone-700 dark:bg-stone-900 dark:hover:border-stone-600">
      <input
        id={id}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={autoFocus}
        aria-describedby={describedBy}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"
      />
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          aria-label={show ? t("hidePhrase") : t("showPhrase")}
          title={show ? t("hidePhrase") : t("showPhrase")}
          className="flex w-10 shrink-0 items-center justify-center border-l border-stone-200 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
        >
          {show ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
        </button>
      )}
    </div>
  );
}

/** New-phrase fields with strength rules, shared by vault creation and phrase change. */
export function NewPhraseFields({ phrase, setPhrase, confirm, setConfirm, showErrors, label }: {
  label?: string;
  phrase: string;
  setPhrase: (v: string) => void;
  confirm: string;
  setConfirm: (v: string) => void;
  showErrors: boolean;
}) {
  const { t, lang } = useT();
  const [show, setShow] = useState(false);
  const [generated, setGenerated] = useState("");
  const weak = phrase.length > 0 && estimateBits(phrase) < MIN_PHRASE_BITS;
  const mismatch = confirm.length > 0 && confirm !== phrase;
  return (
    <>
      <Field label={label ?? t("phrase")} hint={t("phraseHint")} error={showErrors && weak ? t("phraseTooWeak") : undefined}>
        {(id, desc) => (
          <PhraseInput id={id} describedBy={desc} value={phrase} onChange={(v) => { setPhrase(v); setGenerated(""); }} show={show} onToggle={() => setShow((s) => !s)} autoComplete="new-password" />
        )}
      </Field>
      <StrengthMeter phrase={phrase} />
      <div className="-mt-1 flex flex-col gap-2">
        <Button
          size="sm"
          variant="ghost"
          className="-ml-2 self-start text-teal-700 dark:text-teal-400"
          onClick={() => {
            const p = generatePhrase(lang);
            setPhrase(p);
            setConfirm("");
            setGenerated(p);
            setShow(true);
          }}
        >
          <DiceIcon size={15} />
          {t("generatePhrase")}
        </Button>
        {generated && (
          <div className="rounded-lg border border-dashed border-teal-600/60 bg-teal-50 p-3 dark:bg-teal-950/40">
            <p className="font-mono text-[15px] leading-relaxed break-words text-teal-950 dark:text-teal-100">{generated}</p>
            <p className="mt-1.5 text-xs text-teal-900/80 dark:text-teal-200/80">{t("generatedNote")}</p>
          </div>
        )}
      </div>
      <Field label={t("confirmPhrase")} error={mismatch ? t("phraseMismatch") : undefined}>
        {(id, desc) => <PhraseInput id={id} describedBy={desc} value={confirm} onChange={setConfirm} show={show} autoComplete="new-password" />}
      </Field>
    </>
  );
}

export function CreatePhraseScreen({ onCreate, onSignOut, lang, onLang }: {
  onCreate: (phrase: string) => Promise<void>;
  onSignOut: () => void;
  lang: Lang;
  onLang: (l: Lang) => void;
}) {
  const { t } = useT();
  const [phrase, setPhrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [err, setErr] = useState("");
  const strongEnough = estimateBits(phrase) >= MIN_PHRASE_BITS;
  const ok = strongEnough && phrase === confirm && ack;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!ok || busy) return;
    setBusy(true);
    setErr("");
    try {
      await onCreate(phrase);
    } catch {
      setErr(t("genericError"));
      setBusy(false);
    }
  }

  return (
    <Shell lang={lang} onLang={onLang}>
      <form onSubmit={submit} className="flex flex-col gap-4" autoComplete="off">
        <div>
          <h2 className="text-base font-semibold">{t("createTitle")}</h2>
          <p className="mt-1 text-sm leading-relaxed text-pretty text-stone-600 dark:text-stone-400">{t("createBody")}</p>
        </div>
        <NewPhraseFields phrase={phrase} setPhrase={setPhrase} confirm={confirm} setConfirm={setConfirm} showErrors={tried} />
        <div className="rounded-lg bg-red-50 p-3.5 text-sm leading-relaxed text-red-900 dark:bg-red-950/50 dark:text-red-200">
          <p>{t("noRecoveryWarning")}</p>
          <label className="mt-2.5 flex items-start gap-2 font-medium">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
            {t("understand")}
          </label>
        </div>
        {err && <Alert>{err}</Alert>}
        <Button type="submit" variant="primary" disabled={busy || !phrase || !confirm || !ack}>
          {busy ? t("deriving") : t("createVault")}
        </Button>
        <button type="button" onClick={onSignOut} className="self-center text-[13px] text-stone-500 hover:text-stone-900 dark:hover:text-stone-100">
          {t("signOut")}
        </button>
      </form>
    </Shell>
  );
}

export function UnlockScreen({ email, notice, onUnlock, onSignOut, lang, onLang }: {
  email: string;
  notice?: string;
  onUnlock: (phrase: string) => Promise<boolean>;
  onSignOut: () => void;
  lang: Lang;
  onLang: (l: Lang) => void;
}) {
  const { t } = useT();
  const [phrase, setPhrase] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!phrase || busy) return;
    setBusy(true);
    setErr("");
    try {
      const ok = await onUnlock(phrase);
      if (!ok) {
        setErr(t("wrongPhrase"));
        setBusy(false);
      }
    } catch {
      setErr(t("genericError"));
      setBusy(false);
    }
  }

  return (
    <Shell lang={lang} onLang={onLang}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold">{t("unlockTitle")}</h2>
          <p className="mt-1 truncate text-sm text-stone-600 dark:text-stone-400">{t("signedInAs", { email })}</p>
        </div>
        {notice && <Alert tone="info">{notice}</Alert>}
        <Field label={t("phrase")} error={err || undefined}>
          {(id, desc) => (
            <PhraseInput id={id} describedBy={desc} value={phrase} onChange={(v) => { setPhrase(v); setErr(""); }} show={show} onToggle={() => setShow((s) => !s)} autoComplete="current-password" autoFocus />
          )}
        </Field>
        <Button type="submit" variant="primary" disabled={!phrase || busy}>
          {busy ? t("deriving") : t("unlock")}
        </Button>
        <button type="button" onClick={onSignOut} className="self-center text-[13px] text-stone-500 hover:text-stone-900 dark:hover:text-stone-100">
          {t("notYou")}
        </button>
      </form>
    </Shell>
  );
}
