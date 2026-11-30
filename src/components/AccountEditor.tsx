"use client";
import { useState, type ReactNode } from "react";
import { generatePassword } from "@/lib/crypto";
import { useT } from "@/lib/i18n";
import type { Settings } from "@/lib/settings";
import { valueLabel } from "@/lib/tags";
import { emptyAccount, type Account, type SubscriptionCycle } from "@/lib/types";
import { ChevronIcon, CopyIcon, DiceIcon, EyeIcon, EyeOffIcon, StarIcon, TrashIcon } from "./icons";
import TagReview from "./TagReview";
import { chipTone } from "./tagStyle";
import { Button, Field, Input, Modal, cx, inputCls } from "./ui";

export default function AccountEditor(props: {
  initial: Account | null;
  accounts: Account[];
  settings: Settings;
  allCustomTags: string[];
  onSave: (a: Account) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
  onCopy: (s: string) => void;
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
}) {
  const { t, lang } = useT();
  const isNew = !props.initial;
  const [draft, setDraft] = useState<Account>(() => props.initial ?? emptyAccount(crypto.randomUUID()));
  const [step, setStep] = useState<"form" | "tags">("form");
  const [showPw, setShowPw] = useState(false);
  const [moreOpen, setMoreOpen] = useState(() => Boolean(props.initial && hasDetails(props.initial)));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [nameErr, setNameErr] = useState(false);

  const set = <K extends keyof Account>(k: K, v: Account[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const setSub = (patch: Partial<Account["subscription"]>) => setDraft((d) => ({ ...d, subscription: { ...d.subscription, ...patch } }));
  const others = props.accounts.filter((a) => a.id !== draft.id).sort((a, b) => a.name.localeCompare(b.name));

  async function save(a: Account) {
    if (!a.name.trim()) {
      setNameErr(true);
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
    if (!props.initial) return;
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
      setNameErr(true);
      return;
    }
    setStep("tags");
  }

  // Changing the password records when it changed.
  function setPassword(pw: string) {
    setDraft((d) => ({ ...d, password: pw, passwordChangedAt: new Date().toISOString().slice(0, 10) }));
  }

  if (step === "tags") {
    return (
      <TagReview
        key="tags"
        draft={draft}
        settings={props.settings}
        allCustomTags={props.allCustomTags}
        busy={busy}
        error={err}
        onBack={(tags, customTags) => {
          setDraft((d) => ({ ...d, tags, customTags }));
          setStep("form");
        }}
        onSave={(tags, customTags) => save({ ...draft, tags, customTags })}
        onClose={props.onClose}
        guard={props.guard}
      />
    );
  }

  const cycles: { v: SubscriptionCycle; k: "noCycle" | "weekly" | "monthly" | "quarterly" | "yearly" }[] = [
    { v: "", k: "noCycle" },
    { v: "weekly", k: "weekly" },
    { v: "monthly", k: "monthly" },
    { v: "quarterly", k: "quarterly" },
    { v: "yearly", k: "yearly" },
  ];
  const linkOptions = (
    <>
      <option value="">{t("none")}</option>
      {others.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
          {o.loginId ? ` · ${o.loginId}` : ""}
        </option>
      ))}
    </>
  );

  const footer = confirmDelete ? (
    <>
      <p className="mr-auto text-sm font-medium text-red-800 dark:text-red-300" role="alert">
        {t("deleteConfirm", { name: draft.name || "—" })}
      </p>
      <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={busy}>
        {t("keep")}
      </Button>
      <Button variant="dangerSolid" onClick={remove} disabled={busy}>
        {t("deleteForever")}
      </Button>
    </>
  ) : (
    <>
      {!isNew && (
        <Button variant="danger" className="-ml-2 px-3" onClick={() => setConfirmDelete(true)} disabled={busy}>
          <TrashIcon size={16} />
          {t("delete")}
        </Button>
      )}
      <div className="ml-auto flex gap-2">
        <Button variant="ghost" onClick={props.onClose}>
          {t("cancel")}
        </Button>
        <Button type="submit" form="account-form" variant="primary" disabled={busy}>
          {isNew ? t("continueToTags") : busy ? t("saving") : t("save")}
        </Button>
      </div>
    </>
  );

  return (
    <Modal key="form" title={isNew ? t("newAccount") : t("editAccount")} onClose={props.onClose} closeLabel={t("close")} footer={footer} wide>
      <form
        id="account-form"
        className="flex flex-col gap-6 p-5"
        autoComplete="off"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (isNew) goTags();
          else save(draft);
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("name")} error={nameErr ? t("nameRequired") : undefined}>
            {(id, desc) => (
              <Input
                id={id}
                value={draft.name}
                maxLength={100}
                placeholder={t("namePh")}
                aria-invalid={nameErr || undefined}
                aria-describedby={desc}
                autoFocus={isNew}
                onChange={(e) => {
                  set("name", e.target.value);
                  if (e.target.value.trim()) setNameErr(false);
                }}
              />
            )}
          </Field>
          <Field label={t("website")}>
            {(id) => <Input id={id} value={draft.website} maxLength={300} inputMode="url" placeholder="example.com" onChange={(e) => set("website", e.target.value)} />}
          </Field>
          <Field label={t("loginId")}>
            {(id) => (
              <InputGroup>
                <input id={id} className={groupInput} value={draft.loginId} placeholder={t("loginIdPh")} onChange={(e) => set("loginId", e.target.value)} />
                <GroupButton label={t("copy")} disabled={!draft.loginId} onClick={() => props.onCopy(draft.loginId)}>
                  <CopyIcon size={16} />
                </GroupButton>
              </InputGroup>
            )}
          </Field>
          <Field label={t("password")}>
            {(id) => (
              <InputGroup>
                <input
                  id={id}
                  type={showPw ? "text" : "password"}
                  autoComplete="new-password"
                  spellCheck={false}
                  className={cx(groupInput, "font-mono")}
                  value={draft.password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <GroupButton label={showPw ? t("hide") : t("show")} onClick={() => setShowPw((s) => !s)}>
                  {showPw ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                </GroupButton>
                <GroupButton label={t("copy")} disabled={!draft.password} onClick={() => props.onCopy(draft.password)}>
                  <CopyIcon size={16} />
                </GroupButton>
                <GroupButton
                  label={t("generate")}
                  onClick={() => {
                    setPassword(generatePassword());
                    setShowPw(true);
                  }}
                >
                  <DiceIcon size={16} />
                </GroupButton>
              </InputGroup>
            )}
          </Field>
        </div>

        <label className="-mt-2 flex w-fit items-center gap-2 text-sm text-stone-700 dark:text-stone-300">
          <input type="checkbox" className="h-4 w-4" checked={draft.favorite} onChange={(e) => set("favorite", e.target.checked)} />
          <StarIcon size={15} filled={draft.favorite} className={draft.favorite ? "text-amber-500" : "text-stone-400"} />
          {t("favorite")}
        </label>

        {!isNew && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-stone-700 dark:text-stone-300">{t("tags")}</span>
              <Button size="sm" variant="ghost" className="-mr-2 text-teal-700 dark:text-teal-400" onClick={goTags}>
                {t("editTags")}
              </Button>
            </div>
            <div className="flex flex-wrap gap-1">
              {draft.tags.length + draft.customTags.length === 0 && <span className="text-xs text-stone-400">{t("noTags")}</span>}
              {draft.tags.map((tg) => (
                <span key={`${tg.dim}:${tg.value}`} className={cx("rounded-md px-1.5 py-0.5 text-xs", chipTone(tg.dim, tg.value))}>
                  {valueLabel(tg.dim, tg.value, lang)}
                </span>
              ))}
              {draft.customTags.map((c) => (
                <span key={c} className="rounded-md px-1 py-0.5 text-xs text-stone-500">
                  #{c}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="border-t border-stone-200 pt-4 dark:border-stone-800">
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            aria-controls="more-details"
            className="-ml-1 flex items-center gap-1.5 rounded-md px-1 py-1 text-sm font-medium text-stone-800 hover:text-teal-700 dark:text-stone-200 dark:hover:text-teal-400"
          >
            <ChevronIcon size={16} className={cx("transition-transform duration-150", moreOpen && "rotate-90")} />
            {t("moreDetails")}
          </button>
        </div>

        {moreOpen && (
          <div id="more-details" className="-mt-2 flex flex-col gap-7">
            <Section title={t("identity")}>
              <Field label={t("accountNumber")}>
                {(id) => <Input id={id} value={draft.accountNumber} onChange={(e) => set("accountNumber", e.target.value)} />}
              </Field>
            </Section>

            <Section title={t("recovery")}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("recoveryEmail")} hint={t("recoveryEmailHint")}>
                  {(id, desc) => (
                    <select id={id} aria-describedby={desc} className={inputCls} value={draft.recoveryEmailId ?? ""} onChange={(e) => set("recoveryEmailId", e.target.value || null)}>
                      {linkOptions}
                    </select>
                  )}
                </Field>
                <Field label={t("signInWith")} hint={t("signInWithHint")}>
                  {(id, desc) => (
                    <select id={id} aria-describedby={desc} className={inputCls} value={draft.signInWithId ?? ""} onChange={(e) => set("signInWithId", e.target.value || null)}>
                      {linkOptions}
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
                    spellCheck={false}
                    className={cx(inputCls, "h-auto py-2 font-mono")}
                    value={draft.recoveryCodes}
                    onChange={(e) => set("recoveryCodes", e.target.value)}
                  />
                )}
              </Field>
            </Section>

            <Section title={t("money")}>
              <Field label={t("paymentLabel")} hint={t("paymentLabelHint")}>
                {(id, desc) => (
                  <Input id={id} aria-describedby={desc} value={draft.paymentLabel} maxLength={40} placeholder={t("paymentLabelPh")} onChange={(e) => set("paymentLabel", e.target.value)} />
                )}
              </Field>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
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
                {draft.subscription.cycle && (
                  <>
                    <Field label={t("amount")}>
                      {(id) => <Input id={id} inputMode="decimal" className="tabular" value={draft.subscription.amount} onChange={(e) => setSub({ amount: e.target.value })} />}
                    </Field>
                    <Field label={t("currency")}>
                      {(id) => <Input id={id} maxLength={5} value={draft.subscription.currency} onChange={(e) => setSub({ currency: e.target.value.toUpperCase() })} />}
                    </Field>
                    <Field label={t("nextRenewal")}>
                      {(id) => <Input id={id} type="date" className="tabular" value={draft.subscription.nextRenewal} onChange={(e) => setSub({ nextRenewal: e.target.value })} />}
                    </Field>
                  </>
                )}
              </div>
            </Section>

            <Section title={t("history")}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("passwordChangedAt")}>
                  {(id) => <Input id={id} type="date" className="tabular" value={draft.passwordChangedAt} onChange={(e) => set("passwordChangedAt", e.target.value)} />}
                </Field>
                <Field label={t("lastUsedAt")}>
                  {(id) => <Input id={id} type="date" className="tabular" value={draft.lastUsedAt} onChange={(e) => set("lastUsedAt", e.target.value)} />}
                </Field>
              </div>
            </Section>

            <Field label={t("notes")} hint={t("notesHint")}>
              {(id, desc) => (
                <textarea id={id} aria-describedby={desc} rows={4} className={cx(inputCls, "h-auto py-2 leading-relaxed")} value={draft.notes} onChange={(e) => set("notes", e.target.value)} />
              )}
            </Field>
          </div>
        )}

        {err && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {err}
          </p>
        )}
      </form>
    </Modal>
  );
}

function hasDetails(a: Account) {
  return Boolean(
    a.accountNumber || a.recoveryEmailId || a.signInWithId || a.recoveryPhone || a.recoveryCodes || a.paymentLabel || a.subscription.cycle || a.passwordChangedAt || a.lastUsedAt || a.notes,
  );
}

const groupInput =
  "h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-stone-900 outline-none placeholder:text-stone-400 dark:text-stone-100 dark:placeholder:text-stone-500";

function InputGroup({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-10 w-full items-stretch overflow-hidden rounded-lg border border-stone-300 bg-white transition-colors hover:border-stone-400 focus-within:border-teal-600 focus-within:ring-3 focus-within:ring-teal-600/15 dark:border-stone-700 dark:bg-stone-900 dark:hover:border-stone-600">
      {children}
    </div>
  );
}

function GroupButton({ label, children, ...rest }: { label: string; children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className="flex w-10 shrink-0 items-center justify-center border-l border-stone-200 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
    >
      {children}
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-3 text-sm font-semibold text-stone-900 dark:text-stone-100">{title}</legend>
      {children}
    </fieldset>
  );
}
