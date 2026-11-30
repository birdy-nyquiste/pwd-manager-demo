"use client";
import { useState, type ReactNode } from "react";
import { generatePassword } from "@/lib/crypto";
import { useT } from "@/lib/i18n";
import type { Settings } from "@/lib/settings";
import { emptyAccount, type Account, type SubscriptionCycle } from "@/lib/types";
import TagReview from "./TagReview";
import { Button, Field, Input, Modal, cx, inputCls } from "./ui";

export default function AccountEditor(props: {
  initial: Account | null;
  startAt: "form" | "tags";
  accounts: Account[];
  settings: Settings;
  allCustomTags: string[];
  onSave: (a: Account) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
  onCopy: (s: string) => void;
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
}) {
  const { t } = useT();
  const isNew = !props.initial;
  const [draft, setDraft] = useState<Account>(() => props.initial ?? emptyAccount(crypto.randomUUID()));
  const [step, setStep] = useState<"form" | "tags">(props.startAt);
  const [showPw, setShowPw] = useState(false);
  const [moreOpen, setMoreOpen] = useState(!isNew);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const set = <K extends keyof Account>(k: K, v: Account[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const setSub = (patch: Partial<Account["subscription"]>) => setDraft((d) => ({ ...d, subscription: { ...d.subscription, ...patch } }));
  const others = props.accounts.filter((a) => a.id !== draft.id).sort((a, b) => a.name.localeCompare(b.name));

  async function save(a: Account) {
    if (!a.name.trim()) {
      setErr(t("nameRequired"));
      setStep("form");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      await props.onSave({ ...a, name: a.name.trim(), website: a.website.trim() });
      props.onClose();
    } catch {
      setErr(t("genericError"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!props.initial || !window.confirm(t("confirmDelete"))) return;
    setBusy(true);
    try {
      await props.onDelete(props.initial.id);
      props.onClose();
    } catch {
      setErr(t("genericError"));
      setBusy(false);
    }
  }

  function goTags() {
    if (!draft.name.trim()) {
      setErr(t("nameRequired"));
      return;
    }
    setErr("");
    setStep("tags");
  }

  // Changing the password records when it changed.
  function setPassword(pw: string) {
    setDraft((d) => ({ ...d, password: pw, passwordChangedAt: new Date().toISOString().slice(0, 10) }));
  }

  if (step === "tags") {
    return (
      <Modal title={t("reviewTags")} onClose={props.onClose} wide>
        <TagReview
          draft={draft}
          settings={props.settings}
          allCustomTags={props.allCustomTags}
          busy={busy}
          error={err}
          onBack={() => setStep("form")}
          onSave={(tags, customTags) => save({ ...draft, tags, customTags })}
          guard={props.guard}
        />
      </Modal>
    );
  }

  const cycles: { v: SubscriptionCycle; k: "noCycle" | "weekly" | "monthly" | "quarterly" | "yearly" }[] = [
    { v: "", k: "noCycle" },
    { v: "weekly", k: "weekly" },
    { v: "monthly", k: "monthly" },
    { v: "quarterly", k: "quarterly" },
    { v: "yearly", k: "yearly" },
  ];

  return (
    <Modal title={isNew ? t("newAccount") : t("editAccount")} onClose={props.onClose} wide>
      <form
        className="flex flex-col gap-5 p-5"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          if (isNew) goTags();
          else save(draft);
        }}
      >
        <Section title={t("core")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`${t("name")} *`}>
              {(id) => <Input id={id} value={draft.name} maxLength={100} placeholder={t("namePh")} onChange={(e) => set("name", e.target.value)} autoFocus={isNew} />}
            </Field>
            <Field label={t("website")}>
              {(id) => <Input id={id} value={draft.website} maxLength={300} placeholder="example.com" onChange={(e) => set("website", e.target.value)} />}
            </Field>
            <Field label={t("loginId")}>
              {(id) => (
                <div className="flex gap-1.5">
                  <Input id={id} value={draft.loginId} placeholder={t("loginIdPh")} onChange={(e) => set("loginId", e.target.value)} />
                  <Button size="md" variant="outline" disabled={!draft.loginId} onClick={() => props.onCopy(draft.loginId)} aria-label={t("copy")}>
                    ⧉
                  </Button>
                </div>
              )}
            </Field>
            <Field label={t("password")}>
              {(id) => (
                <div className="flex gap-1.5">
                  <Input
                    id={id}
                    type={showPw ? "text" : "password"}
                    autoComplete="new-password"
                    className="font-mono"
                    value={draft.password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Button variant="outline" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? t("hide") : t("show")}>
                    {showPw ? "🙈" : "👁"}
                  </Button>
                  <Button variant="outline" disabled={!draft.password} onClick={() => props.onCopy(draft.password)} aria-label={t("copy")}>
                    ⧉
                  </Button>
                  <Button variant="outline" onClick={() => { setPassword(generatePassword()); setShowPw(true); }} title={t("generate")}>
                    ⟳
                  </Button>
                </div>
              )}
            </Field>
          </div>
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-teal-700" checked={draft.favorite} onChange={(e) => set("favorite", e.target.checked)} />★ {t("favorite")}
          </label>
        </Section>

        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          className="flex items-center gap-2 text-sm font-medium text-teal-700 dark:text-teal-400"
        >
          <span className={cx("transition-transform", moreOpen && "rotate-90")}>▸</span> {t("more")}
        </button>

        {moreOpen && (
          <>
            <Section title={t("identity")}>
              <Field label={t("accountNumber")}>
                {(id) => <Input id={id} value={draft.accountNumber} onChange={(e) => set("accountNumber", e.target.value)} />}
              </Field>
            </Section>

            <Section title={t("recovery")}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("recoveryEmail")}>
                  {(id) => (
                    <select id={id} className={inputCls} value={draft.recoveryEmailId ?? ""} onChange={(e) => set("recoveryEmailId", e.target.value || null)}>
                      <option value="">{t("none")}</option>
                      {others.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                          {o.loginId ? ` · ${o.loginId}` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label={t("signInWith")}>
                  {(id) => (
                    <select id={id} className={inputCls} value={draft.signInWithId ?? ""} onChange={(e) => set("signInWithId", e.target.value || null)}>
                      <option value="">{t("none")}</option>
                      {others.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                          {o.loginId ? ` · ${o.loginId}` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label={t("recoveryPhone")}>
                  {(id) => <Input id={id} type="tel" value={draft.recoveryPhone} onChange={(e) => set("recoveryPhone", e.target.value)} />}
                </Field>
              </div>
              <Field label={t("recoveryCodes")}>
                {(id) => (
                  <textarea
                    id={id}
                    rows={2}
                    className={cx(inputCls, "h-auto py-2 font-mono")}
                    value={draft.recoveryCodes}
                    onChange={(e) => set("recoveryCodes", e.target.value)}
                  />
                )}
              </Field>
            </Section>

            <Section title={t("money")}>
              <Field label={t("paymentLabel")}>
                {(id) => <Input id={id} value={draft.paymentLabel} maxLength={40} placeholder={t("paymentLabelPh")} onChange={(e) => set("paymentLabel", e.target.value)} />}
              </Field>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Field label={t("cycle")}>
                  {(id) => (
                    <select id={id} className={inputCls} value={draft.subscription.cycle} onChange={(e) => setSub({ cycle: e.target.value as SubscriptionCycle })}>
                      {cycles.map((c) => (
                        <option key={c.v} value={c.v}>
                          {t(c.k)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label={t("amount")}>
                  {(id) => <Input id={id} inputMode="decimal" value={draft.subscription.amount} disabled={!draft.subscription.cycle} onChange={(e) => setSub({ amount: e.target.value })} />}
                </Field>
                <Field label={t("currency")}>
                  {(id) => <Input id={id} maxLength={5} value={draft.subscription.currency} disabled={!draft.subscription.cycle} onChange={(e) => setSub({ currency: e.target.value.toUpperCase() })} />}
                </Field>
                <Field label={t("nextRenewal")}>
                  {(id) => <Input id={id} type="date" value={draft.subscription.nextRenewal} disabled={!draft.subscription.cycle} onChange={(e) => setSub({ nextRenewal: e.target.value })} />}
                </Field>
              </div>
            </Section>

            <Section title={t("history")}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("passwordChangedAt")}>
                  {(id) => <Input id={id} type="date" value={draft.passwordChangedAt} onChange={(e) => set("passwordChangedAt", e.target.value)} />}
                </Field>
                <Field label={t("lastUsedAt")}>
                  {(id) => <Input id={id} type="date" value={draft.lastUsedAt} onChange={(e) => set("lastUsedAt", e.target.value)} />}
                </Field>
              </div>
            </Section>

            <Section title={t("notes")}>
              <Field label={t("notes")} hint={t("notesHint")}>
                {(id) => <textarea id={id} rows={4} className={cx(inputCls, "h-auto py-2")} value={draft.notes} onChange={(e) => set("notes", e.target.value)} />}
              </Field>
            </Section>
          </>
        )}

        {err && <p className="text-sm text-red-600">{err}</p>}

        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center gap-2 border-t border-stone-200 bg-white px-5 py-3 dark:border-stone-800 dark:bg-stone-900">
          {!isNew && (
            <Button variant="danger" onClick={remove} disabled={busy}>
              {t("delete")}
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" onClick={props.onClose}>
              {t("cancel")}
            </Button>
            {!isNew && (
              <Button variant="outline" onClick={goTags}>
                {t("editTags")}
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={busy}>
              {isNew ? `${t("next")} →` : busy ? t("saving") : t("save")}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{title}</legend>
      {children}
    </fieldset>
  );
}
