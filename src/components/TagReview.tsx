"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { suggestLocal } from "@/lib/known-services";
import { isChina, type Settings } from "@/lib/settings";
import { DIMENSIONS, SUGGESTABLE_DIMENSIONS, type AppliedTag, type DimensionId, type Suggestion } from "@/lib/tags";
import { domainOf, type Account } from "@/lib/types";
import { ArrowLeftIcon, SparkleIcon, XIcon } from "./icons";
import { selectedTone } from "./tagStyle";
import { Button, Modal, cx, inputCls } from "./ui";

type AiState = "idle" | "loading" | "local" | "remote" | "unavailable" | "off";

/** Tags that follow directly from fields the user filled in. */
function ruleTags(a: Account): AppliedTag[] {
  const out: AppliedTag[] = [];
  if (a.paymentLabel.trim()) out.push({ dim: "money", value: "card_on_file", source: "rule" });
  if (a.subscription.cycle) out.push({ dim: "money", value: "recurring", source: "rule" });
  if (a.lastUsedAt) {
    const days = (Date.now() - new Date(a.lastUsedAt).getTime()) / 86_400_000;
    const value = days <= 14 ? "active" : days <= 180 ? "occasional" : "dormant";
    out.push({ dim: "lifecycle", value, source: "rule" });
  }
  return out;
}

/**
 * Merge suggested values into the current tags. A dimension the user has
 * touched is never changed. `replaceAi` swaps earlier AI picks for new ones.
 */
function merge(current: AppliedTag[], add: AppliedTag[], replaceAi: boolean): AppliedTag[] {
  let tags = current.slice();
  const byDim = new Map<DimensionId, AppliedTag[]>();
  for (const t of add) byDim.set(t.dim, [...(byDim.get(t.dim) ?? []), t]);
  for (const [dim, vals] of byDim) {
    const existing = tags.filter((t) => t.dim === dim);
    if (existing.some((t) => t.source === "user")) continue;
    if (existing.length && !(replaceAi && existing.every((t) => t.source !== "user"))) {
      // Keep what is there, but let rules add to a multi-select dimension.
      if (DIMENSIONS.find((d) => d.id === dim)?.select === "many") {
        for (const v of vals) if (!tags.some((t) => t.dim === dim && t.value === v.value)) tags.push(v);
        tags = tags.filter((t) => !(t.dim === dim && t.value === "none" && tags.some((o) => o.dim === dim && o.value !== "none")));
      }
      continue;
    }
    tags = tags.filter((t) => t.dim !== dim).concat(vals);
  }
  return tags;
}

function fromSuggestion(s: Suggestion, source: "ai" | "rule"): AppliedTag[] {
  const out: AppliedTag[] = [];
  for (const dim of SUGGESTABLE_DIMENSIONS) for (const value of s[dim] ?? []) out.push({ dim, value, source });
  return out;
}

export default function TagReview(props: {
  draft: Account;
  settings: Settings;
  allCustomTags: string[];
  busy: boolean;
  error: string;
  onBack: (tags: AppliedTag[], customTags: string[]) => void;
  onSave: (tags: AppliedTag[], customTags: string[]) => void;
  onClose: () => void;
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
}) {
  const { draft, settings } = props;
  const { t, lang } = useT();
  const [tags, setTags] = useState<AppliedTag[]>(() => merge(draft.tags, ruleTags(draft), false));
  // Tags present when this step opened. Anything suggested after that is "new"
  // and drawn outlined until saved.
  const [initialKeys] = useState(() => new Set(draft.tags.map(keyOf)));
  const [custom, setCustom] = useState<string[]>(draft.customTags);
  const [customInput, setCustomInput] = useState("");
  const [ai, setAi] = useState<AiState>("idle");
  const started = useRef(false);

  const suggest = useCallback(
    async (force: boolean) => {
      const domain = domainOf(draft.website);
      const local = force ? null : suggestLocal(draft.name, domain, isChina(settings.homeCountry));
      const localComplete = local && SUGGESTABLE_DIMENSIONS.every((d) => local[d]?.length);
      if (local) setTags((cur) => merge(cur, fromSuggestion(local, "rule"), force));
      if (localComplete) {
        setAi("local");
        return;
      }
      if (!settings.aiEnabled) {
        setAi(local ? "local" : "off");
        return;
      }
      setAi("loading");
      try {
        const { suggestion } = await props.guard(() =>
          api.post<{ suggestion: Suggestion }>("/api/suggest-tags", { name: draft.name.trim(), domain, homeCountry: settings.homeCountry }),
        );
        // AI fills only what the local table didn't.
        setTags((cur) => merge(cur, fromSuggestion(suggestion, "ai"), force));
        setAi("remote");
      } catch (e) {
        setAi(local ? "local" : "unavailable");
        if (!(e instanceof ApiError)) console.warn("suggest failed", e);
      }
    },
    [draft.name, draft.website, settings.aiEnabled, settings.homeCountry, props],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Only ask when some suggestable dimension is still empty.
    const missing = SUGGESTABLE_DIMENSIONS.some((d) => !draft.tags.some((tg) => tg.dim === d));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- kicks off the async suggestion once
    if (missing) suggest(false);
  }, [suggest, draft.tags]);

  function toggle(dim: DimensionId, value: string, select: "one" | "many") {
    setTags((cur) => {
      const has = cur.find((x) => x.dim === dim && x.value === value);
      if (has) return cur.filter((x) => x !== has);
      if (select === "one") return cur.filter((x) => x.dim !== dim).concat({ dim, value, source: "user" });
      // "none" is exclusive with every other money value.
      let next = cur;
      if (value === "none") next = next.filter((x) => x.dim !== dim);
      else next = next.filter((x) => !(x.dim === dim && x.value === "none"));
      return next.concat({ dim, value, source: "user" });
    });
  }

  function addCustom() {
    const v = customInput.trim().replace(/^#/, "").slice(0, 30);
    if (v && !custom.includes(v) && custom.length < 20) setCustom([...custom, v]);
    setCustomInput("");
  }

  const statusText =
    ai === "loading"
      ? t("aiThinking")
      : ai === "local"
        ? t("aiUsedLocal")
        : ai === "remote"
          ? t("aiUsedRemote")
          : ai === "off"
            ? t("aiOff")
            : ai === "unavailable"
              ? t("aiUnavailable")
              : "";

  const footer = (
    <>
      <Button variant="ghost" className="-ml-2 px-3" onClick={() => props.onBack(tags, custom)}>
        <ArrowLeftIcon size={16} />
        {t("back")}
      </Button>
      <Button variant="primary" className="ml-auto" disabled={props.busy || ai === "loading"} onClick={() => props.onSave(tags, custom)}>
        {props.busy ? t("saving") : t("saveAccount")}
      </Button>
    </>
  );

  return (
    <Modal title={`${t("reviewTags")} · ${draft.name}`} onClose={props.onClose} closeLabel={t("close")} footer={footer} wide>
      <div className="flex flex-col gap-6 p-5">
        <div className="flex flex-col gap-3">
          <p className="text-sm leading-relaxed text-pretty text-stone-600 dark:text-stone-400">{t("reviewHint")}</p>
          {statusText && (
            <div
              role="status"
              className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-stone-100 px-3 py-2 text-[13px] text-stone-700 dark:bg-stone-800/70 dark:text-stone-300"
            >
              {ai === "loading" ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" aria-hidden="true" />
              ) : (
                <SparkleIcon size={15} className="text-teal-700 dark:text-teal-400" />
              )}
              <span className="flex-1">{statusText}</span>
              {settings.aiEnabled && ai !== "loading" && (
                <button type="button" className="font-medium text-teal-700 hover:underline dark:text-teal-400" onClick={() => suggest(true)}>
                  {t("suggestAgain")}
                </button>
              )}
            </div>
          )}
        </div>

        {DIMENSIONS.map((d) => (
          <fieldset key={d.id}>
            <legend className="mb-2 flex flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-semibold">{d.label[lang]}</span>
              <span className="text-[13px] text-stone-500 dark:text-stone-400">
                {d.question[lang]}
                {!d.suggestable && ` · ${t("youOnly")}`}
              </span>
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {d.values.map((v) => {
                const applied = tags.find((x) => x.dim === d.id && x.value === v.id);
                const fresh = applied && applied.source !== "user" && !initialKeys.has(keyOf(applied));
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={Boolean(applied)}
                    title={v.hint?.[lang]}
                    onClick={() => toggle(d.id, v.id, d.select)}
                    className={cx(
                      "inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-[13px] transition-colors duration-150",
                      !applied &&
                        "border border-stone-300 text-stone-700 hover:border-stone-400 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:border-stone-600 dark:hover:bg-stone-800",
                      applied && !fresh && cx("border border-transparent font-medium", selectedTone(d.id, v.id)),
                      fresh &&
                        "border border-dashed border-teal-600 bg-teal-50 font-medium text-teal-900 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200",
                    )}
                  >
                    {v.label[lang]}
                    {applied && applied.source !== "user" && (
                      <span className="text-[11px] font-normal opacity-75">· {applied.source === "ai" ? t("setByAi") : t("setByRule")}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{t("customTags")}</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            {custom.map((c) => (
              <span key={c} className="inline-flex h-8 items-center gap-0.5 rounded-md bg-stone-100 pr-1 pl-2.5 text-[13px] dark:bg-stone-800">
                #{c}
                <button
                  type="button"
                  aria-label={t("removeTag", { name: c })}
                  onClick={() => setCustom(custom.filter((x) => x !== c))}
                  className="flex h-6 w-6 items-center justify-center rounded text-stone-500 hover:bg-stone-200 hover:text-stone-900 dark:hover:bg-stone-700 dark:hover:text-stone-100"
                >
                  <XIcon size={13} />
                </button>
              </span>
            ))}
            <input
              list="custom-tag-options"
              value={customInput}
              maxLength={30}
              placeholder={t("addCustomTag")}
              aria-label={t("addCustomTag")}
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addCustom();
                }
              }}
              onBlur={addCustom}
              className={cx(inputCls, "h-8 w-auto min-w-56 flex-1 text-[13px]")}
            />
            <datalist id="custom-tag-options">
              {props.allCustomTags
                .filter((c) => !custom.includes(c))
                .map((c) => (
                  <option key={c} value={c} />
                ))}
            </datalist>
          </div>
        </fieldset>

        {props.error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {props.error}
          </p>
        )}
      </div>
    </Modal>
  );
}

const keyOf = (t: AppliedTag) => `${t.dim}:${t.value}`;
