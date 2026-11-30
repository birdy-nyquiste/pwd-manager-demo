"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { createVaultKey, decryptJson, deriveWrappingKey, encryptJson, newKdf, unwrapVaultKey, type Kdf, type WrappedKey } from "@/lib/crypto";
import { LangContext, tr } from "@/lib/i18n";
import { defaultSettings, loadSettings, saveSettings, type Settings } from "@/lib/settings";
import type { Lang } from "@/lib/tags";
import type { Account, EncryptedItem } from "@/lib/types";
import { CreatePhraseScreen, SignInScreen, UnlockScreen } from "./AuthScreens";
import VaultView from "./VaultView";

type User = { id: string; email: string };
type VaultMeta = { kdf: Kdf } & WrappedKey;

/** Everything needed while unlocked. Lives in memory only and is dropped on lock. */
export type VaultSession = { user: User; vaultKey: CryptoKey; meta: VaultMeta };

type Phase =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "signedOut"; notice?: string }
  | { kind: "create"; user: User }
  | { kind: "locked"; user: User; meta: VaultMeta; notice?: string }
  | { kind: "vault" };

export default function App() {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [session, setSession] = useState<VaultSession | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const lastActivity = useRef(0);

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

  /** Work out where the user is: signed out, needs a vault, or locked. */
  const resolve = useCallback(async (notice?: string) => {
    try {
      const { data } = await authClient.getSession();
      if (!data) return setPhase({ kind: "signedOut", notice });
      const user = { id: data.user.id, email: data.user.email };
      const { vault } = await api.get<{ vault: VaultMeta | null }>("/api/vault");
      if (!vault) setPhase({ kind: "create", user });
      else setPhase({ kind: "locked", user, meta: vault, notice });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setPhase({ kind: "signedOut", notice });
      else setPhase({ kind: "error" });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    resolve();
  }, [resolve]);

  const dropKeys = useCallback(() => {
    setSession(null);
    setAccounts([]);
  }, []);

  const lock = useCallback(
    (reason?: "idle") => {
      if (!session) return;
      const { user, meta } = session;
      dropKeys();
      setPhase({ kind: "locked", user, meta, notice: reason === "idle" ? tr(settings.lang, "lockedIdle") : undefined });
    },
    [session, dropKeys, settings.lang],
  );

  const signOut = useCallback(async () => {
    dropKeys();
    await authClient.signOut().catch(() => {});
    setPhase({ kind: "signedOut" });
  }, [dropKeys]);

  // A 401 anywhere means the sign-in ended (expired, or signed out elsewhere).
  const guard = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          dropKeys();
          setPhase({ kind: "signedOut", notice: tr(settings.lang, "sessionExpired") });
        }
        throw e;
      }
    },
    [dropKeys, settings.lang],
  );

  const openVault = useCallback(async (user: User, meta: VaultMeta, vaultKey: CryptoKey) => {
    const { items } = await api.get<{ items: EncryptedItem[] }>("/api/items");
    const decrypted: Account[] = [];
    for (const it of items) {
      try {
        decrypted.push(await decryptJson<Account>(vaultKey, user.id, it.id, it.iv, it.ciphertext));
      } catch {
        console.warn("Skipping an item that failed to decrypt", it.id);
      }
    }
    lastActivity.current = Date.now();
    setSession({ user, vaultKey, meta });
    setAccounts(decrypted);
    setPhase({ kind: "vault" });
  }, []);

  const createVault = useCallback(
    async (user: User, phrase: string) => {
      const kdf = newKdf();
      const wrappingKey = await deriveWrappingKey(phrase, kdf);
      const { vaultKey, wrappedKey, wrappedKeyIv } = await createVaultKey(wrappingKey);
      await guard(() => api.post("/api/vault", { kdf, wrappedKey, wrappedKeyIv }));
      await openVault(user, { kdf, wrappedKey, wrappedKeyIv }, vaultKey);
    },
    [guard, openVault],
  );

  /** Returns false for a wrong phrase. */
  const unlock = useCallback(
    async (user: User, meta: VaultMeta, phrase: string): Promise<boolean> => {
      const wrappingKey = await deriveWrappingKey(phrase, meta.kdf);
      let vaultKey: CryptoKey;
      try {
        vaultKey = await unwrapVaultKey(meta, wrappingKey);
      } catch {
        return false;
      }
      await guard(() => openVault(user, meta, vaultKey));
      return true;
    },
    [guard, openVault],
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
      const payload = await encryptJson(session.vaultKey, session.user.id, updated.id, updated);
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

  /** Encrypt and save imported accounts one by one, reporting progress. */
  const importAccounts = useCallback(
    async (list: Account[], onProgress: (done: number) => void) => {
      if (!session) return;
      let done = 0;
      for (const a of list) {
        const payload = await encryptJson(session.vaultKey, session.user.id, a.id, a);
        await guard(() => api.put(`/api/items/${a.id}`, payload));
        setAccounts((cur) => [a, ...cur]);
        onProgress(++done);
      }
    },
    [session, guard],
  );

  /**
   * Phrase change with full rotation: a new vault key, every account
   * re-encrypted, and the server swapping all of it in one transaction.
   */
  const changePhrase = useCallback(
    async (current: string, next: string): Promise<"ok" | "wrong"> => {
      if (!session) return "wrong";
      const oldWrapping = await deriveWrappingKey(current, session.meta.kdf);
      try {
        await unwrapVaultKey(session.meta, oldWrapping);
      } catch {
        return "wrong";
      }
      const kdf = newKdf();
      const wrappingKey = await deriveWrappingKey(next, kdf);
      const { vaultKey, wrappedKey, wrappedKeyIv } = await createVaultKey(wrappingKey);
      const items = await Promise.all(
        accounts.map(async (a) => ({ id: a.id, ...(await encryptJson(vaultKey, session.user.id, a.id, a)) })),
      );
      await guard(() => api.post("/api/vault/rotate", { kdf, wrappedKey, wrappedKeyIv, items }));
      setSession({ ...session, vaultKey, meta: { kdf, wrappedKey, wrappedKeyIv } });
      return "ok";
    },
    [session, accounts, guard],
  );

  const onLang = (l: Lang) => updateSettings({ lang: l });

  let body: React.ReactNode = null;
  if (phase.kind === "loading") {
    body = <Centered>{tr(settings.lang, "loading")}</Centered>;
  } else if (phase.kind === "error") {
    body = <Centered>{tr(settings.lang, "serverError")}</Centered>;
  } else if (phase.kind === "signedOut") {
    body = <SignInScreen notice={phase.notice} onSignedIn={() => resolve()} lang={settings.lang} onLang={onLang} />;
  } else if (phase.kind === "create") {
    const user = phase.user;
    body = <CreatePhraseScreen onCreate={(p) => createVault(user, p)} onSignOut={signOut} lang={settings.lang} onLang={onLang} />;
  } else if (phase.kind === "locked") {
    const { user, meta } = phase;
    body = (
      <UnlockScreen
        email={user.email}
        notice={phase.notice}
        onUnlock={(p) => unlock(user, meta, p)}
        onSignOut={signOut}
        lang={settings.lang}
        onLang={onLang}
      />
    );
  } else if (session) {
    body = (
      <VaultView
        accounts={accounts}
        session={session}
        settings={settings}
        onSettings={updateSettings}
        onSave={saveAccount}
        onDelete={deleteAccount}
        onLock={() => lock()}
        onSignOut={signOut}
        onChangePhrase={changePhrase}
        onImport={importAccounts}
        guard={guard}
      />
    );
  }

  return <LangContext.Provider value={settings.lang}>{body}</LangContext.Provider>;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main role="status" className="flex min-h-dvh items-center justify-center p-6 text-sm text-stone-500">
      {children}
    </main>
  );
}
