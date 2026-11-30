"use client";
import { useMemo, useState } from "react";
import { useT } from "@/lib/i18n";
import type { Settings } from "@/lib/settings";
import { DIMENSIONS, DIMENSION_BY_ID, valueLabel, type DimensionId } from "@/lib/tags";
import { domainOf, type Account } from "@/lib/types";
import AccountEditor from "./AccountEditor";
import type { VaultSession } from "./App";
import { CopyIcon, FilterIcon, GearIcon, LockIcon, PlusIcon, SearchIcon, StarIcon, VaultMark } from "./icons";
import SettingsPanel from "./SettingsPanel";
import { chipTone } from "./tagStyle";
import { Button, Toast, copySecret, cx, inputCls } from "./ui";

type Filters = Partial<Record<DimensionId, string[]>>;

const CARD_ORDER: DimensionId[] = ["risk", "service", "money", "space", "lifecycle", "signin", "region"];

export default function VaultView(props: {
  accounts: Account[];
  session: VaultSession;
  settings: Settings;
  onSettings: (p: Partial<Settings>) => void;
  onSave: (a: Account) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onLock: () => void;
  onSignOut: () => void;
  onChangePhrase: (current: string, next: string) => Promise<"ok" | "wrong">;
  onImport: (list: Account[], onProgress: (done: number) => void) => Promise<void>;
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
}) {
  const { accounts, settings } = props;
  const { t, lang } = useT();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>({});
  const [customFilter, setCustomFilter] = useState<string[]>([]);
  const [favOnly, setFavOnly] = useState(false);
  const [editing, setEditing] = useState<{ account: Account | null } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [toast, setToast] = useState("");

  const allCustom = useMemo(
    () => Array.from(new Set(accounts.flatMap((a) => a.customTags))).sort((a, b) => a.localeCompare(b)),
    [accounts],
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const a of accounts) {
      for (const tag of a.tags) c[`${tag.dim}:${tag.value}`] = (c[`${tag.dim}:${tag.value}`] ?? 0) + 1;
      for (const ct of a.customTags) c[`custom:${ct}`] = (c[`custom:${ct}`] ?? 0) + 1;
    }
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

  const activeFilterCount =
    Object.values(filters).reduce((n, v) => n + (v?.length ?? 0), 0) + customFilter.length + (favOnly ? 1 : 0);
  const narrowed = activeFilterCount > 0 || query.trim() !== "";

  function toggleFilter(dim: DimensionId, value: string) {
    setFilters((f) => {
      const cur = f[dim] ?? [];
      return { ...f, [dim]: cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value] };
    });
  }

  function clearAll() {
    setFilters({});
    setCustomFilter([]);
    setFavOnly(false);
    setQuery("");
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

  const countLabel = narrowed
    ? t("countFiltered", { shown: filtered.length, n: accounts.length })
    : accounts.length === 1
      ? t("countOne")
      : t("countAll", { n: accounts.length });

  const filterChip = (key: string, label: string, n: number, on: boolean, onClick: () => void) => (
    <button
      key={key}
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] transition-colors duration-150",
        on
          ? "bg-teal-700 text-white dark:bg-teal-600"
          : "text-stone-700 hover:bg-stone-200/70 dark:text-stone-300 dark:hover:bg-stone-800",
      )}
    >
      {label}
      <span className={cx("tabular text-xs", on ? "text-teal-100" : "text-stone-400 dark:text-stone-500")}>{n}</span>
    </button>
  );

  const filterPanel = (
    <div className="flex flex-col gap-5">
      <div className="flex h-7 items-center justify-between">
        <h2 className="text-sm font-semibold">{t("filters")}</h2>
        {activeFilterCount > 0 && (
          <button type="button" className="text-[13px] font-medium text-teal-700 hover:underline dark:text-teal-400" onClick={clearAll}>
            {t("clearFilters")}
          </button>
        )}
      </div>
      <label className="flex items-center gap-2 text-[13px] text-stone-700 dark:text-stone-300">
        <input type="checkbox" className="h-4 w-4" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} />
        {t("favorites")}
      </label>
      {DIMENSIONS.map((d) => {
        // Only values that some account carries, plus any already selected.
        const values = d.values.filter((v) => (counts[`${d.id}:${v.id}`] ?? 0) > 0 || filters[d.id]?.includes(v.id));
        if (!values.length) return null;
        return (
          <div key={d.id}>
            <h3 className="mb-1.5 text-xs font-medium text-stone-500 dark:text-stone-400">{d.label[lang]}</h3>
            <div className="-mx-2 flex flex-wrap gap-0.5">
              {values.map((v) =>
                filterChip(v.id, v.label[lang], counts[`${d.id}:${v.id}`] ?? 0, Boolean(filters[d.id]?.includes(v.id)), () =>
                  toggleFilter(d.id, v.id),
                ),
              )}
            </div>
          </div>
        );
      })}
      {allCustom.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-xs font-medium text-stone-500 dark:text-stone-400">{t("customTags")}</h3>
          <div className="-mx-2 flex flex-wrap gap-0.5">
            {allCustom.map((c) => {
              const on = customFilter.includes(c);
              return filterChip(c, `#${c}`, counts[`custom:${c}`] ?? 0, on, () =>
                setCustomFilter((f) => (on ? f.filter((x) => x !== c) : [...f, c])),
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-stone-50/90 backdrop-blur-md dark:border-stone-800 dark:bg-stone-950/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3 sm:flex-nowrap">
          <div className="flex items-center gap-2.5 lg:w-72">
            <VaultMark size={28} />
            <span className="font-semibold">{t("appName")}</span>
          </div>
          <div className="relative order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-1">
            <SearchIcon size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("search")}
              aria-label={t("search")}
              className={cx(inputCls, "pl-9")}
            />
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Button size="icon" variant="ghost" className="relative lg:hidden" onClick={() => setShowFilters(true)} aria-label={t("filters")}>
              <FilterIcon size={18} />
              {activeFilterCount > 0 && (
                <span className="tabular absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-teal-700 px-1 text-[10px] text-white">
                  {activeFilterCount}
                </span>
              )}
            </Button>
            <Button size="icon" variant="ghost" onClick={() => setShowSettings(true)} aria-label={t("settings")} title={t("settings")}>
              <GearIcon size={18} />
            </Button>
            <Button size="icon" variant="ghost" onClick={props.onLock} aria-label={t("lock")} title={t("lock")}>
              <LockIcon size={18} />
            </Button>
            <Button variant="primary" className="ml-1 max-sm:w-10 max-sm:px-0" onClick={() => setEditing({ account: null })} aria-label={t("add")}>
              <PlusIcon size={18} />
              <span className="max-sm:hidden">{t("add")}</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-8 px-4 py-6">
        <aside className="hidden w-64 shrink-0 lg:block" aria-label={t("filters")}>
          <div className="sticky top-22 max-h-[calc(100dvh-7rem)] overflow-y-auto pr-2 pb-6">{filterPanel}</div>
        </aside>

        <main className="min-w-0 flex-1">
          {accounts.length > 0 && (
            <p className="tabular mb-3 flex h-7 items-center text-[13px] text-stone-500 dark:text-stone-400" aria-live="polite">
              {countLabel}
            </p>
          )}
          {accounts.length === 0 ? (
            <div className="mx-auto max-w-md py-16 text-center">
              <h2 className="text-lg font-semibold">{t("emptyTitle")}</h2>
              <p className="mt-2 text-sm leading-relaxed text-pretty text-stone-600 dark:text-stone-400">{t("emptyBody")}</p>
              <Button variant="primary" className="mt-6" onClick={() => setEditing({ account: null })}>
                <PlusIcon size={18} />
                {t("add")}
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 px-6 py-12 text-center dark:border-stone-700">
              <p className="text-sm text-stone-600 dark:text-stone-400">{t("noMatches")}</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={clearAll}>
                {t("clearFilters")}
              </Button>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {filtered.map((a) => (
                <AccountCard key={a.id} account={a} onOpen={() => setEditing({ account: a })} onCopy={copy} />
              ))}
            </ul>
          )}
        </main>
      </div>

      {showFilters && (
        <div className="fixed inset-0 z-40 bg-stone-950/50 lg:hidden" onMouseDown={() => setShowFilters(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("filters")}
            className="absolute inset-y-0 right-0 flex w-[88%] max-w-sm flex-col bg-white dark:bg-stone-900"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="min-h-0 flex-1 overflow-y-auto p-5">{filterPanel}</div>
            <div className="border-t border-stone-200 p-4 dark:border-stone-800">
              <Button variant="primary" className="w-full" onClick={() => setShowFilters(false)}>
                {countLabel}
              </Button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <AccountEditor
          initial={editing.account}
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
          onSignOut={props.onSignOut}
          onChangePhrase={props.onChangePhrase}
          onImport={props.onImport}
          accounts={accounts}
          accountCount={accounts.length}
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
  const tags = [...a.tags].sort((x, y) => CARD_ORDER.indexOf(x.dim) - CARD_ORDER.indexOf(y.dim));
  return (
    <li className="group relative flex flex-col rounded-xl border border-stone-200 bg-white transition-[border-color,box-shadow] duration-150 hover:border-stone-300 hover:shadow-[0_4px_16px_-6px_rgb(0_0_0/0.12)] dark:border-stone-800 dark:bg-stone-900 dark:hover:border-stone-700">
      <div className="flex items-start gap-3 p-4 pb-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-[15px] font-semibold text-stone-600 dark:bg-stone-800 dark:text-stone-300"
        >
          {Array.from(a.name.trim())[0]?.toUpperCase() ?? "?"}
        </span>
        <div className="min-w-0 flex-1">
          {/* The name is the card's main control; its hit area covers the card body. */}
          <button
            type="button"
            onClick={onOpen}
            className="flex max-w-full items-center gap-1.5 text-left font-medium after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-teal-600"
          >
            <span className="truncate">{a.name}</span>
            {a.favorite && <StarIcon filled size={14} className="shrink-0 text-amber-500" />}
          </button>
          <p className="truncate text-[13px] text-stone-500 dark:text-stone-400">{domain || t("noWebsite")}</p>
          {a.loginId && <p className="truncate text-[13px] text-stone-700 dark:text-stone-300">{a.loginId}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1 px-4">
        {tags.length === 0 && a.customTags.length === 0 && <span className="text-xs text-stone-400 dark:text-stone-500">{t("noTags")}</span>}
        {tags.map((tg) => (
          <span
            key={`${tg.dim}:${tg.value}`}
            title={DIMENSION_BY_ID[tg.dim]?.label[lang]}
            className={cx("rounded-md px-1.5 py-0.5 text-xs", chipTone(tg.dim, tg.value))}
          >
            {valueLabel(tg.dim, tg.value, lang)}
          </span>
        ))}
        {a.customTags.map((c) => (
          <span key={c} className="rounded-md px-1 py-0.5 text-xs text-stone-500 dark:text-stone-400">
            #{c}
          </span>
        ))}
      </div>
      <div className="relative z-10 mt-auto flex gap-1 px-2 pt-3 pb-2">
        <Button size="sm" variant="ghost" disabled={!a.loginId} onClick={() => onCopy(a.loginId)} className="text-stone-600 dark:text-stone-400">
          <CopyIcon size={15} />
          {t("copyLogin")}
        </Button>
        <Button size="sm" variant="ghost" disabled={!a.password} onClick={() => onCopy(a.password)} className="text-stone-600 dark:text-stone-400">
          <CopyIcon size={15} />
          {t("copyPassword")}
        </Button>
      </div>
    </li>
  );
}
