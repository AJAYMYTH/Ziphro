import { deriveVaultCryptoKey } from './crypto';

export const LEGACY_VAULT_SESSION_STORAGE_KEY = 'ziphro_vault_session';
export const LEGACY_MASTER_PASSWORD_KEY = 'ziphro_master_password';
export const DEFAULT_VAULT_IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes inactivity auto-lock
export const DEFAULT_VAULT_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 hours absolute cap

const VAULT_CHANNEL_NAME = 'ziphro-vault-session';

export type VaultLockReason = 'manual' | 'signout' | 'expired' | 'decrypt-error' | 'cross-tab';

export interface VaultSessionData {
  userId: string;
  cryptoKey: CryptoKey;
  createdAt: number;
  lastActiveAt: number;
}

type VaultBroadcastMessage =
  | { type: 'REQUEST_VAULT_SESSION'; userId: string }
  | {
      type: 'VAULT_SESSION_GRANT';
      userId: string;
      cryptoKey: CryptoKey;
      createdAt: number;
      lastActiveAt: number;
    }
  | { type: 'VAULT_SESSION_LOCKED'; reason: VaultLockReason };

const memorySessions = new Map<string, VaultSessionData>();
const lockListeners = new Set<(reason: VaultLockReason) => void>();

let idleTimeoutMs = DEFAULT_VAULT_IDLE_TIMEOUT_MS;
let maxAgeMs = DEFAULT_VAULT_MAX_AGE_MS;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let activityListenersBound = false;
let lastActivityTouchAt = 0;

function isValidCryptoKey(value: unknown): value is CryptoKey {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    'extractable' in value &&
    'algorithm' in value &&
    'usages' in value
  );
}

function broadcastMessage(msg: VaultBroadcastMessage): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(VAULT_CHANNEL_NAME);
    channel.postMessage(msg);
    channel.close();
  } catch {
    // Some browsers/test environments disallow cloning CryptoKey across channels; degrade cleanly
  }
}

function stopIdleTimer(): void {
  if (idleTimer !== null) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
}

function scheduleIdleTimer(): void {
  stopIdleTimer();
  if (memorySessions.size === 0) return;

  const now = Date.now();
  let nextDeadline = Infinity;
  for (const entry of memorySessions.values()) {
    const idleDeadline = entry.lastActiveAt + idleTimeoutMs;
    const maxDeadline = entry.createdAt + maxAgeMs;
    nextDeadline = Math.min(nextDeadline, idleDeadline, maxDeadline);
  }

  const delay = Math.max(100, nextDeadline - now);
  idleTimer = setTimeout(() => {
    const checkNow = Date.now();
    for (const [uid, entry] of memorySessions.entries()) {
      if (isSessionExpired(entry, checkNow)) {
        memorySessions.delete(uid);
        if (memorySessions.size === 0) {
          clearVaultSession({ reason: 'expired' });
        }
      }
    }
    if (memorySessions.size > 0) {
      scheduleIdleTimer();
    }
  }, delay);

  if (typeof (idleTimer as any)?.unref === 'function') {
    (idleTimer as any).unref();
  }
}

function bindActivityListeners(): void {
  if (activityListenersBound || typeof window === 'undefined') return;
  activityListenersBound = true;

  const onUserActivity = () => {
    const now = Date.now();
    if (now - lastActivityTouchAt < 5000) return;
    lastActivityTouchAt = now;
    touchVaultSession();
  };

  for (const evt of ['pointerdown', 'keydown', 'focus']) {
    window.addEventListener(evt, onUserActivity, { passive: true });
  }
  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      touchVaultSession();
    }
  });
}

function isSessionExpired(entry: VaultSessionData, now: number = Date.now()): boolean {
  return now - entry.lastActiveAt > idleTimeoutMs || now - entry.createdAt > maxAgeMs;
}

/**
 * Deletes any legacy plaintext vault keys stored in `sessionStorage` from older versions.
 */
export function purgeLegacyVaultStorage(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(LEGACY_VAULT_SESSION_STORAGE_KEY);
    sessionStorage.removeItem(LEGACY_MASTER_PASSWORD_KEY);
  } catch {
    // Ignore restricted storage environments
  }
}

/**
 * Configures idle & absolute session lifetimes (useful in tests or custom policies).
 */
export function setVaultTimeoutConfig(config: { idleTimeoutMs?: number; maxAgeMs?: number }): void {
  if (typeof config.idleTimeoutMs === 'number' && config.idleTimeoutMs > 0) {
    idleTimeoutMs = config.idleTimeoutMs;
  }
  if (typeof config.maxAgeMs === 'number' && config.maxAgeMs > 0) {
    maxAgeMs = config.maxAgeMs;
  }
  if (memorySessions.size > 0) {
    scheduleIdleTimer();
  }
}

/**
 * Subscribes a UI surface to immediate lock notifications (idle expiry, manual Lock Vault,
 * cross-tab lock, or sign-out) so decrypted tasks in React/DOM state are cleared immediately.
 */
export function subscribeVaultLock(listener: (reason: VaultLockReason) => void): () => void {
  lockListeners.add(listener);
  return () => {
    lockListeners.delete(listener);
  };
}

/**
 * Refreshes activity timestamp on unlocked RAM sessions and prunes any expired entries.
 */
export function touchVaultSession(userId?: string): boolean {
  const now = Date.now();
  let touched = false;

  for (const [uid, entry] of memorySessions.entries()) {
    if (isSessionExpired(entry, now)) {
      clearVaultSession({ reason: 'expired' });
      return false;
    }
    if (!userId || uid === userId) {
      entry.lastActiveAt = now;
      touched = true;
    }
  }

  if (touched) {
    scheduleIdleTimer();
  }
  return touched;
}

/**
 * Reads the RAM-only non-extractable vault unlock session bound to `userId`.
 * Returns `null` cleanly if not unlocked or expired. Never touches browser storage.
 */
export function getVaultSession(userId?: string): VaultSessionData | null {
  purgeLegacyVaultStorage();
  const now = Date.now();

  if (userId) {
    const entry = memorySessions.get(userId);
    if (!entry) return null;
    if (isSessionExpired(entry, now)) {
      clearVaultSession({ reason: 'expired' });
      return null;
    }
    entry.lastActiveAt = now;
    scheduleIdleTimer();
    return entry;
  }

  for (const entry of memorySessions.values()) {
    if (isSessionExpired(entry, now)) {
      clearVaultSession({ reason: 'expired' });
      return null;
    }
    entry.lastActiveAt = now;
    scheduleIdleTimer();
    return entry;
  }

  return null;
}

/**
 * Derives (or adopts) a non-extractable `CryptoKey` (`extractable: false`) strictly in JS RAM,
 * discards any raw passphrase material, and optionally broadcasts to sibling open tabs.
 */
export async function setVaultSession(
  userId: string,
  passwordOrCryptoKey: string | CryptoKey
): Promise<VaultSessionData> {
  purgeLegacyVaultStorage();

  let cryptoKey: CryptoKey;
  if (typeof passwordOrCryptoKey === 'string') {
    cryptoKey = await deriveVaultCryptoKey(passwordOrCryptoKey, userId);
  } else {
    cryptoKey = passwordOrCryptoKey;
  }

  if (!isValidCryptoKey(cryptoKey)) {
    throw new Error('Invalid vault CryptoKey');
  }
  if (cryptoKey.extractable) {
    throw new Error('Vault CryptoKey must be non-extractable (extractable: false)');
  }

  // Strictly isolate single active account in RAM
  for (const existingUid of Array.from(memorySessions.keys())) {
    if (existingUid !== userId) {
      memorySessions.delete(existingUid);
    }
  }

  const now = Date.now();
  const session: VaultSessionData = {
    userId,
    cryptoKey,
    createdAt: now,
    lastActiveAt: now,
  };

  memorySessions.set(userId, session);
  bindActivityListeners();
  scheduleIdleTimer();

  broadcastMessage({
    type: 'VAULT_SESSION_GRANT',
    userId: session.userId,
    cryptoKey: session.cryptoKey,
    createdAt: session.createdAt,
    lastActiveAt: session.lastActiveAt,
  });

  return session;
}

/**
 * Wipes all in-memory vault keys, purges legacy browser storage, notifies in-page
 * components to wipe decrypted task state, and optionally locks sibling tabs.
 */
export function clearVaultSession(
  options: { broadcast?: boolean; reason?: VaultLockReason } = {}
): void {
  const reason: VaultLockReason = options.reason ?? 'manual';
  memorySessions.clear();
  stopIdleTimer();
  purgeLegacyVaultStorage();

  if (options.broadcast !== false) {
    broadcastMessage({ type: 'VAULT_SESSION_LOCKED', reason });
  }

  for (const listener of Array.from(lockListeners)) {
    try {
      listener(reason);
    } catch {
      // Isolate listener exceptions cleanly
    }
  }
}

/**
 * Resolves the active RAM vault session for `userId`, or queries open sibling Ziphro tabs
 * in the same browser via `BroadcastChannel` (structured-cloned non-extractable `CryptoKey`).
 */
export async function requestCrossTabVaultSession(
  userId: string,
  timeoutMs: number = 150
): Promise<VaultSessionData | null> {
  const existing = getVaultSession(userId);
  if (existing) return existing;

  if (typeof BroadcastChannel === 'undefined') return null;

  return new Promise((resolve) => {
    let settled = false;
    let channel: BroadcastChannel;
    try {
      channel = new BroadcastChannel(VAULT_CHANNEL_NAME);
    } catch {
      resolve(null);
      return;
    }

    const cleanup = (result: VaultSessionData | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        channel.close();
      } catch {
        // ignore close errors
      }
      resolve(result);
    };

    const timer = setTimeout(() => cleanup(null), timeoutMs);

    channel.onmessage = (event: MessageEvent<VaultBroadcastMessage>) => {
      const msg = event.data;
      if (
        msg &&
        msg.type === 'VAULT_SESSION_GRANT' &&
        msg.userId === userId &&
        isValidCryptoKey(msg.cryptoKey) &&
        !msg.cryptoKey.extractable
      ) {
        const adopted: VaultSessionData = {
          userId,
          cryptoKey: msg.cryptoKey,
          createdAt: typeof msg.createdAt === 'number' ? msg.createdAt : Date.now(),
          lastActiveAt: Date.now(),
        };
        if (isSessionExpired(adopted)) {
          cleanup(null);
          return;
        }
        memorySessions.set(userId, adopted);
        bindActivityListeners();
        scheduleIdleTimer();
        cleanup(adopted);
      }
    };

    try {
      channel.postMessage({ type: 'REQUEST_VAULT_SESSION', userId } satisfies VaultBroadcastMessage);
    } catch {
      cleanup(null);
    }
  });
}

/**
 * Subscribes the current tab to share its RAM non-extractable `CryptoKey` with newly opened
 * same-origin tabs and immediately lock when Sign Out or Lock Vault runs elsewhere.
 */
export function initVaultSessionSync(): () => void {
  purgeLegacyVaultStorage();
  if (typeof BroadcastChannel === 'undefined') {
    return () => {};
  }

  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(VAULT_CHANNEL_NAME);
  } catch {
    return () => {};
  }

  channel.onmessage = (event: MessageEvent<VaultBroadcastMessage>) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === 'REQUEST_VAULT_SESSION' && msg.userId) {
      const active = getVaultSession(msg.userId);
      if (active) {
        try {
          channel.postMessage({
            type: 'VAULT_SESSION_GRANT',
            userId: active.userId,
            cryptoKey: active.cryptoKey,
            createdAt: active.createdAt,
            lastActiveAt: active.lastActiveAt,
          } satisfies VaultBroadcastMessage);
        } catch {
          // Structured clone unsupported for CryptoKey; sibling tab will prompt cleanly
        }
      }
    } else if (msg.type === 'VAULT_SESSION_LOCKED') {
      clearVaultSession({ broadcast: false, reason: 'cross-tab' });
    }
  };

  return () => {
    try {
      channel.close();
    } catch {
      // ignore close errors
    }
  };
}
