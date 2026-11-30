"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { suggestLocal } from "@/lib/known-services";
import { isChina, type Settings } from "@/lib/settings";
import { DIMENSIONS, SUGGESTABLE_DIMENSIONS, type AppliedTag, type DimensionId, type Suggestion } from "@/lib/tags";
import { domainOf, type Account } from "@/lib/types";
import { chipTone } from "./tagStyle";
import { Button, cx, inputCls } from "./ui";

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
  onBack: () => void;
  onSave: (tags: AppliedTag[], customTags: string[]) => void;
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
}) {
  const { draft, settings } = props;
  const { t, lang } = useT();
  const [tags, setTags] = useState<AppliedTag[]>(() => merge(draft.tags, ruleTags(draft), false));
  const [custom, setCustom] = useState<string[]>(draft.customTags);
  const [customInput, setCustomInput] = useState("");
  const [ai, setAi] = useState<AiState>("idle");
  const [aiError, setAiError] = useState("");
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
      setAiError("");
      try {
        const { suggestion } = await props.guard(() =>
          api.post<{ suggestion: Suggestion }>("/api/suggest-tags", { name: draft.name.trim(), domain, homeCountry: settings.homeCountry }),
        );
        // AI fills only what the local table didn't.
        setTags((cur) => merge(cur, fromSuggestion(suggestion, "ai"), force));
        setAi("remote");
      } catch (e) {
        setAi(local ? "local" : "unavailable");
        setAiError(e instanceof ApiError ? e.message : "");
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
              ? `${t("aiUnavailable")}${aiError ? `: ${aiError}` : ""}`
              : "";

  return (
    <div className="flex flex-col gap-5 p-5">
      <div>
        <p className="font-medium">{draft.name}</p>
        <p className="text-xs text-stone-500">{domainOf(draft.website) || "—"}</p>
      </div>
      <p className="text-sm text-stone-600 dark:text-stone-400">{t("reviewHint")}</p>
      {statusText && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-stone-100 px-3 py-2 text-xs dark:bg-stone-800">
          {ai === "loading" && <span className="h-3 w-3 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" />}
          <span>{statusText}</span>
          {settings.aiEnabled && ai !== "loading" && (
            <button type="button" className="ml-auto text-teal-700 hover:underline dark:text-teal-400" onClick={() => suggest(true)}>
              ✦ {t("suggestAgain")}
            </button>
          )}
        </div>
      )}

      {DIMENSIONS.map((d) => (
        <div key={d.id}>
          <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2">
            <h3 className="text-sm font-semibold">{d.label[lang]}</h3>
            <span className="text-xs text-stone-500">{d.question[lang]}</span>
            {!d.suggestable && <span className="text-[11px] text-stone-400">· {t("youOnly")}</span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {d.values.map((v) => {
              const applied = tags.find((x) => x.dim === d.id && x.value === v.id);
              const pending = applied && applied.source !== "user";
              return (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={Boolean(applied)}
                  title={v.hint?.[lang]}
                  onClick={() => toggle(d.id, v.id, d.select)}
                  className={cx(
                    "rounded-full border px-2.5 py-1 text-xs transition-colors",
                    applied
                      ? cx(chipTone(d.id, v.id), pending ? "border-dashed border-current" : "border-transparent font-medium")
                      : "border-stone-300 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800",
                  )}
                >
                  {v.label[lang]}
                  {applied?.source === "ai" && <span className="ml-1 opacity-70">✦ {t("setByAi")}</span>}
                  {applied?.source === "rule" && <span className="ml-1 opacity-70">· {t("setByRule")}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div>
        <h3 className="mb-1.5 text-sm font-semibold">{t("customTags")}</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          {custom.map((c) => (
            <span key={c} className="flex items-center gap-1 rounded-full border border-stone-300 px-2.5 py-1 text-xs dark:border-stone-700">
              #{c}
              <button type="button" aria-label={`Remove ${c}`} onClick={() => setCustom(custom.filter((x) => x !== c))} className="text-stone-400 hover:text-red-600">
                ×
              </button>
            </span>
          ))}
          <input
            list="custom-tag-options"
            value={customInput}
            maxLength={30}
            placeholder={t("addCustomTag")}
            onChange={(e) => setCustomInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addCustom();
              }
            }}
            onBlur={addCustom}
            className={cx(inputCls, "h-8 w-44 text-xs")}
          />
          <datalist id="custom-tag-options">
            {props.allCustomTags.filter((c) => !custom.includes(c)).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
      </div>

      {props.error && <p className="text-sm text-red-600">{props.error}</p>}

      <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center gap-2 border-t border-stone-200 bg-white px-5 py-3 dark:border-stone-800 dark:bg-stone-900">
        <Button variant="ghost" onClick={props.onBack}>
          ← {t("back")}
        </Button>
        <Button variant="primary" className="ml-auto" disabled={props.busy || ai === "loading"} onClick={() => props.onSave(tags, custom)}>
          {props.busy ? t("saving") : t("saveAccount")}
        </Button>
      </div>
    </div>
  );
}
