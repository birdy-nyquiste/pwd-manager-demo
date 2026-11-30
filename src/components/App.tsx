"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { decryptJson, encryptJson, type WrappedKey } from "@/lib/crypto";
import { LangContext } from "@/lib/i18n";
import { loadSettings, saveSettings, defaultSettings, type Settings } from "@/lib/settings";
import type { Lang } from "@/lib/tags";
import type { Account, EncryptedItem } from "@/lib/types";
import { SetupScreen, UnlockScreen } from "./AuthScreens";
import VaultView from "./VaultView";

/** Everything needed while unlocked. Lives in memory only and is dropped on lock. */
export type VaultSession = {
  vaultKey: CryptoKey;
  wrappingKey: CryptoKey;
  wrapped: WrappedKey;
  salt: string;
  iterations: number;
};

type Phase =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "setup"; setupConfigured: boolean }
  | { kind: "unlock"; salt: string; iterations: number; notice?: string }
  | { kind: "vault" };

type Params = { initialized: boolean; setupConfigured?: boolean; salt?: string; iterations?: number };

const NOTICES: Record<Lang, { idle: string; expired: string }> = {
  en: { idle: "Locked after inactivity.", expired: "Session expired. Unlock again." },
  zh: { idle: "因闲置已自动锁定。", expired: "会话已过期，请重新解锁。" },
};

export default function App() {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [session, setSession] = useState<VaultSession | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const lastActivity = useRef(0);

  // Settings come from localStorage, which only exists in the browser.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from browser storage
    setSettings(loadSettings());
  }, []);

  useEffect(() => {
    document.documentElement.lang = settings.lang === "zh" ? "zh-CN" : "en";
  }, [settings.lang]);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const loadParams = useCallback(async (notice?: string) => {
    try {
      const p = await api.get<Params>("/api/vault/params");
      if (!p.initialized) setPhase({ kind: "setup", setupConfigured: Boolean(p.setupConfigured) });
      else setPhase({ kind: "unlock", salt: p.salt!, iterations: p.iterations!, notice });
    } catch {
      setPhase({ kind: "error" });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    loadParams();
  }, [loadParams]);

  const lock = useCallback(
    async (reason?: "idle" | "expired") => {
      setSession(null);
      setAccounts([]);
      if (reason !== "expired") await api.post("/api/auth/lock", {}).catch(() => {});
      await loadParams(reason ? NOTICES[settings.lang][reason] : undefined);
    },
    [loadParams, settings.lang],
  );

  // Any 401 while unlocked means the server session ended.
  const guard = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await lock("expired");
        throw e;
      }
    },
    [lock],
  );

  const onUnlocked = useCallback(
    async (s: VaultSession) => {
      setSession(s);
      lastActivity.current = Date.now();
      const { items } = await api.get<{ items: EncryptedItem[] }>("/api/items");
      const decrypted: Account[] = [];
      for (const it of items) {
        try {
          decrypted.push(await decryptJson<Account>(s.vaultKey, it.id, it.iv, it.ciphertext));
        } catch {
          console.warn("Skipping an item that failed to decrypt", it.id);
        }
      }
      setAccounts(decrypted);
      setPhase({ kind: "vault" });
    },
    [],
  );

  // Auto-lock after idle time.
  useEffect(() => {
    if (phase.kind !== "vault") return;
    const bump = () => (lastActivity.current = Date.now());
    const events = ["mousemove", "keydown", "mousedown", "touchstart", "scroll"] as const;
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }));
    const timer = setInterval(() => {
      if (Date.now() - lastActivity.current > settings.autoLockMin * 60_000) lock("idle");
    }, 10_000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bump));
      clearInterval(timer);
    };
  }, [phase.kind, settings.autoLockMin, lock]);

  const saveAccount = useCallback(
    async (a: Account) => {
      if (!session) return;
      const updated = { ...a, updatedAt: new Date().toISOString() };
      const payload = await encryptJson(session.vaultKey, updated.id, updated);
      await guard(() => api.put(`/api/items/${updated.id}`, payload));
      setAccounts((list) => {
        const i = list.findIndex((x) => x.id === updated.id);
        if (i === -1) return [updated, ...list];
        const copy = list.slice();
        copy[i] = updated;
        return copy;
      });
    },
    [session, guard],
  );

  const deleteAccount = useCallback(
    async (id: string) => {
      await guard(() => api.del(`/api/items/${id}`));
      // Clear links that pointed at the deleted account.
      setAccounts((list) =>
        list
          .filter((x) => x.id !== id)
          .map((x) =>
            x.recoveryEmailId === id || x.signInWithId === id
              ? {
                  ...x,
                  recoveryEmailId: x.recoveryEmailId === id ? null : x.recoveryEmailId,
                  signInWithId: x.signInWithId === id ? null : x.signInWithId,
                }
              : x,
          ),
      );
    },
    [guard],
  );

  const onLang = (l: Lang) => updateSettings({ lang: l });

  let body: React.ReactNode;
  if (phase.kind === "loading") {
    body = <Centered>{settings.lang === "zh" ? "加载中…" : "Loading…"}</Centered>;
  } else if (phase.kind === "error") {
    body = (
      <Centered>
        {settings.lang === "zh" ? "服务器尚未配置（缺少数据库）。" : "The server isn't configured yet (database missing)."}
      </Centered>
    );
  } else if (phase.kind === "setup") {
    body = <SetupScreen setupConfigured={phase.setupConfigured} onDone={onUnlocked} lang={settings.lang} onLang={onLang} />;
  } else if (phase.kind === "unlock" || !session) {
    body =
      phase.kind === "unlock" ? (
        <UnlockScreen
          salt={phase.salt}
          iterations={phase.iterations}
          notice={phase.notice}
          onDone={onUnlocked}
          lang={settings.lang}
          onLang={onLang}
        />
      ) : null;
  } else {
    body = (
      <VaultView
        accounts={accounts}
        session={session}
        settings={settings}
        onSettings={updateSettings}
        onSave={saveAccount}
        onDelete={deleteAccount}
        onLock={() => lock()}
        onSessionChange={setSession}
        guard={guard}
      />
    );
  }

  return <LangContext.Provider value={settings.lang}>{body}</LangContext.Provider>;
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="flex min-h-screen items-center justify-center p-6 text-sm text-stone-500">{children}</main>;
}
