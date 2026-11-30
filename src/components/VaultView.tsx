"use client";
import { useMemo, useState } from "react";
import { useT } from "@/lib/i18n";
import type { Settings } from "@/lib/settings";
import { DIMENSIONS, DIMENSION_BY_ID, valueLabel, type DimensionId } from "@/lib/tags";
import { domainOf, type Account } from "@/lib/types";
import AccountEditor from "./AccountEditor";
import type { VaultSession } from "./App";
import { LangToggle } from "./AuthScreens";
import SettingsPanel from "./SettingsPanel";
import { chipTone } from "./tagStyle";
import { Button, Toast, copySecret, cx, inputCls } from "./ui";

type Filters = Partial<Record<DimensionId, string[]>>;

export default function VaultView(props: {
  accounts: Account[];
  session: VaultSession;
  settings: Settings;
  onSettings: (p: Partial<Settings>) => void;
  onSave: (a: Account) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onLock: () => void;
  onSessionChange: (s: VaultSession) => void;
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
}) {
  const { accounts, settings } = props;
  const { t, lang } = useT();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>({});
  const [customFilter, setCustomFilter] = useState<string[]>([]);
  const [favOnly, setFavOnly] = useState(false);
  const [editing, setEditing] = useState<{ account: Account | null; startAt: "form" | "tags" } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [toast, setToast] = useState("");

  const allCustom = useMemo(
    () => Array.from(new Set(accounts.flatMap((a) => a.customTags))).sort((a, b) => a.localeCompare(b)),
    [accounts],
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const a of accounts) for (const tag of a.tags) c[`${tag.dim}:${tag.value}`] = (c[`${tag.dim}:${tag.value}`] ?? 0) + 1;
    for (const a of accounts) for (const ct of a.customTags) c[`custom:${ct}`] = (c[`custom:${ct}`] ?? 0) + 1;
    return c;
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return accounts
      .filter((a) => {
        if (favOnly && !a.favorite) return false;
        if (q && ![a.name, a.website, a.loginId].some((f) => f.toLowerCase().includes(q))) return false;
        // OR inside a dimension, AND across dimensions.
        for (const [dim, vals] of Object.entries(filters)) {
          if (!vals?.length) continue;
          if (!a.tags.some((tg) => tg.dim === dim && vals.includes(tg.value))) return false;
        }
        if (customFilter.length && !customFilter.some((c) => a.customTags.includes(c))) return false;
        return true;
      })
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));
  }, [accounts, query, filters, customFilter, favOnly]);

  const activeFilterCount = Object.values(filters).reduce((n, v) => n + (v?.length ?? 0), 0) + customFilter.length + (favOnly ? 1 : 0);

  function toggleFilter(dim: DimensionId, value: string) {
    setFilters((f) => {
      const cur = f[dim] ?? [];
      return { ...f, [dim]: cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value] };
    });
  }

  async function copy(text: string) {
    if (!text) return;
    try {
      await copySecret(text);
      setToast(t("copied"));
    } catch {
      setToast(t("genericError"));
    }
  }

  const filterPanel = (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">{t("filters")}</h2>
        {activeFilterCount > 0 && (
          <button
            type="button"
            className="text-xs text-teal-700 hover:underline dark:text-teal-400"
            onClick={() => {
              setFilters({});
              setCustomFilter([]);
              setFavOnly(false);
            }}
          >
            {t("clearFilters")}
          </button>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-teal-700" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} />
        ★ {t("favorites")}
      </label>
      {DIMENSIONS.map((d) => (
        <div key={d.id}>
          <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-stone-500">{d.label[lang]}</h3>
          <div className="flex flex-wrap gap-1.5">
            {d.values.map((v) => {
              const on = filters[d.id]?.includes(v.id);
              const n = counts[`${d.id}:${v.id}`] ?? 0;
              return (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleFilter(d.id, v.id)}
                  className={cx(
                    "rounded-full border px-2 py-0.5 text-xs transition-colors",
                    on
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-stone-300 hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800",
                    !on && n === 0 && "opacity-50",
                  )}
                >
                  {v.label[lang]} <span className={on ? "text-teal-100" : "text-stone-400"}>{n}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {allCustom.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-stone-500">{t("customTags")}</h3>
          <div className="flex flex-wrap gap-1.5">
            {allCustom.map((c) => {
              const on = customFilter.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCustomFilter((f) => (on ? f.filter((x) => x !== c) : [...f, c]))}
                  className={cx(
                    "rounded-full border px-2 py-0.5 text-xs",
                    on ? "border-teal-700 bg-teal-700 text-white" : "border-stone-300 hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800",
                  )}
                >
                  #{c} <span className={on ? "text-teal-100" : "text-stone-400"}>{counts[`custom:${c}`] ?? 0}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-stone-50/90 backdrop-blur dark:border-stone-800 dark:bg-stone-950/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3">
          <div className="mr-2 flex items-center gap-2 font-semibold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">🔐</span>
            <span className="hidden sm:inline">{t("appName")}</span>
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
            className={cx(inputCls, "order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-auto")}
          />
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="outline" className="lg:hidden" onClick={() => setShowFilters(true)}>
              {t("filters")}
              {activeFilterCount > 0 && ` (${activeFilterCount})`}
            </Button>
            <LangToggle lang={lang} onLang={(l) => props.onSettings({ lang: l })} />
            <Button size="sm" variant="ghost" onClick={() => setShowSettings(true)} aria-label={t("settings")}>
              ⚙︎<span className="hidden sm:inline">{t("settings")}</span>
            </Button>
            <Button size="sm" variant="ghost" onClick={props.onLock}>
              🔒<span className="hidden sm:inline">{t("lock")}</span>
            </Button>
            <Button size="sm" variant="primary" onClick={() => setEditing({ account: null, startAt: "form" })}>
              ＋<span className="hidden sm:inline">{t("add")}</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6">
        <aside className="hidden w-72 shrink-0 lg:block">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pr-2">{filterPanel}</div>
        </aside>

        <main className="min-w-0 flex-1">
          <p className="mb-3 text-xs text-stone-500">
            {filtered.length} / {accounts.length} {t("accounts")}
          </p>
          {accounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 p-10 text-center dark:border-stone-700">
              <p className="mb-4 text-sm text-stone-500">{t("noAccounts")}</p>
              <Button variant="primary" onClick={() => setEditing({ account: null, startAt: "form" })}>
                ＋ {t("add")}
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-stone-300 p-10 text-center text-sm text-stone-500 dark:border-stone-700">
              {t("noMatches")}
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((a) => (
                <AccountCard
                  key={a.id}
                  account={a}
                  onOpen={() => setEditing({ account: a, startAt: "form" })}
                  onCopy={copy}
                />
              ))}
            </ul>
          )}
        </main>
      </div>

      {showFilters && (
        <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onMouseDown={() => setShowFilters(false)}>
          <div
            className="absolute inset-y-0 right-0 w-[85%] max-w-sm overflow-y-auto bg-white p-5 dark:bg-stone-900"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex justify-end">
              <Button size="sm" variant="ghost" onClick={() => setShowFilters(false)}>
                {t("close")} ✕
              </Button>
            </div>
            {filterPanel}
          </div>
        </div>
      )}

      {editing && (
        <AccountEditor
          initial={editing.account}
          startAt={editing.startAt}
          accounts={accounts}
          settings={settings}
          allCustomTags={allCustom}
          onSave={props.onSave}
          onDelete={props.onDelete}
          onClose={() => setEditing(null)}
          onCopy={copy}
          guard={props.guard}
        />
      )}

      {showSettings && (
        <SettingsPanel
          settings={settings}
          session={props.session}
          onSettings={props.onSettings}
          onSessionChange={props.onSessionChange}
          onClose={() => setShowSettings(false)}
          guard={props.guard}
        />
      )}

      {toast && <Toast message={toast} onDone={() => setToast("")} />}
    </div>
  );
}

function AccountCard({ account: a, onOpen, onCopy }: { account: Account; onOpen: () => void; onCopy: (s: string) => void }) {
  const { t, lang } = useT();
  const domain = domainOf(a.website);
  const order: DimensionId[] = ["service", "risk", "money", "space", "lifecycle", "signin", "region"];
  const tags = [...a.tags].sort((x, y) => order.indexOf(x.dim) - order.indexOf(y.dim));
  return (
    <li className="group flex flex-col rounded-xl border border-stone-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md dark:border-stone-800 dark:bg-stone-900">
      <button type="button" onClick={onOpen} className="flex items-start gap-3 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-stone-200 text-base font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-200">
          {Array.from(a.name.trim())[0]?.toUpperCase() ?? "?"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 font-medium">
            <span className="truncate">{a.name}</span>
            {a.favorite && <span className="text-amber-500">★</span>}
          </span>
          <span className="block truncate text-xs text-stone-500">{domain || "—"}</span>
          {a.loginId && <span className="block truncate text-xs text-stone-600 dark:text-stone-400">{a.loginId}</span>}
        </span>
      </button>
      <div className="mt-3 flex flex-wrap gap-1">
        {tags.length === 0 && a.customTags.length === 0 && <span className="text-xs text-stone-400">{t("untagged")}</span>}
        {tags.map((tg) => (
          <span
            key={`${tg.dim}:${tg.value}`}
            title={DIMENSION_BY_ID[tg.dim]?.label[lang]}
            className={cx("rounded-full px-2 py-0.5 text-[11px]", chipTone(tg.dim, tg.value))}
          >
            {valueLabel(tg.dim, tg.value, lang)}
            {tg.source === "ai" && <span className="ml-1 opacity-60">✦</span>}
          </span>
        ))}
        {a.customTags.map((c) => (
          <span key={c} className="rounded-full border border-stone-300 px-2 py-0.5 text-[11px] dark:border-stone-700">
            #{c}
          </span>
        ))}
      </div>
      <div className="mt-3 flex gap-2 border-t border-stone-100 pt-3 dark:border-stone-800">
        <Button size="sm" variant="ghost" disabled={!a.loginId} onClick={() => onCopy(a.loginId)}>
          ⧉ {t("loginId")}
        </Button>
        <Button size="sm" variant="ghost" disabled={!a.password} onClick={() => onCopy(a.password)}>
          ⧉ {t("password")}
        </Button>
      </div>
    </li>
  );
}
