import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { encrypt, decrypt } from '../src/lib/crypto';
import type { TaskBundle } from '../src/lib/types';
import {
  LEGACY_VAULT_SESSION_STORAGE_KEY,
  LEGACY_MASTER_PASSWORD_KEY,
  DEFAULT_VAULT_IDLE_TIMEOUT_MS,
  DEFAULT_VAULT_MAX_AGE_MS,
  getVaultSession,
  setVaultSession,
  clearVaultSession,
  requestCrossTabVaultSession,
  initVaultSessionSync,
  subscribeVaultLock,
  setVaultTimeoutConfig,
  purgeLegacyVaultStorage,
  type VaultLockReason,
} from '../src/lib/vaultSession';
import {
  VaultDecryptError,
  VaultRequestError,
  fetchAndDecryptUserVault,
  encryptVaultPayload,
} from '../src/lib/vaultClient';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

function createMockBroadcastBus() {
  const channels = new Set<{
    onmessage: ((event: MessageEvent) => void) | null;
    closed: boolean;
  }>();

  class MockBroadcastChannel {
    name: string;
    onmessage: ((event: MessageEvent) => void) | null = null;
    closed = false;

    constructor(name: string) {
      this.name = name;
      channels.add(this);
    }

    postMessage(data: any) {
      if (this.closed) return;
      for (const peer of Array.from(channels)) {
        if (peer !== this && !peer.closed && peer.onmessage) {
          queueMicrotask(() => {
            peer.onmessage?.({ data } as MessageEvent);
          });
        }
      }
    }

    close() {
      this.closed = true;
      channels.delete(this);
    }
  }

  return MockBroadcastChannel;
}

describe('vaultSession RAM-only non-extractable CryptoKey & cross-tab sync', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    clearVaultSession({ broadcast: false });
    setVaultTimeoutConfig({
      idleTimeoutMs: DEFAULT_VAULT_IDLE_TIMEOUT_MS,
      maxAgeMs: DEFAULT_VAULT_MAX_AGE_MS,
    });
  });

  afterEach(() => {
    clearVaultSession({ broadcast: false });
    setVaultTimeoutConfig({
      idleTimeoutMs: DEFAULT_VAULT_IDLE_TIMEOUT_MS,
      maxAgeMs: DEFAULT_VAULT_MAX_AGE_MS,
    });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('derives non-extractable CryptoKey in RAM only and never persists anything to sessionStorage', async () => {
    const saved = await setVaultSession('user-a', 'CorrectHorseBattery1!');

    expect(saved.userId).toBe('user-a');
    expect(saved.cryptoKey.extractable).toBe(false);
    expect(saved.cryptoKey.algorithm.name).toBe('AES-GCM');
    expect(saved.cryptoKey.usages).toEqual(expect.arrayContaining(['encrypt', 'decrypt']));
    expect((saved as any).password).toBeUndefined();
    expect((saved as any).encKeyB64).toBeUndefined();

    // Non-extractable key must reject raw export attempts
    await expect(crypto.subtle.exportKey('raw', saved.cryptoKey)).rejects.toThrow();

    // Zero browser storage artifacts
    expect(sessionStorage.length).toBe(0);
    expect(sessionStorage.getItem(LEGACY_VAULT_SESSION_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(LEGACY_MASTER_PASSWORD_KEY)).toBeNull();

    expect(getVaultSession('user-a')?.cryptoKey).toBe(saved.cryptoKey);
    expect(getVaultSession('user-b')).toBeNull();

    // Switching user clears previous user's RAM session strictly
    await setVaultSession('user-b', 'SecondPassword#2');
    expect(getVaultSession('user-a')).toBeNull();
    expect(getVaultSession('user-b')).not.toBeNull();
  });

  it('purges legacy ziphro_vault_session and ziphro_master_password from sessionStorage', () => {
    sessionStorage.setItem(LEGACY_VAULT_SESSION_STORAGE_KEY, '{"userId":"old"}');
    sessionStorage.setItem(LEGACY_MASTER_PASSWORD_KEY, 'OldPlaintext!');

    purgeLegacyVaultStorage();

    expect(sessionStorage.getItem(LEGACY_VAULT_SESSION_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(LEGACY_MASTER_PASSWORD_KEY)).toBeNull();
  });

  it('auto-locks inactive RAM sessions and notifies subscribeVaultLock listeners', async () => {
    setVaultTimeoutConfig({ idleTimeoutMs: 40, maxAgeMs: 1000 });

    const lockReasons: VaultLockReason[] = [];
    const unsubscribe = subscribeVaultLock((reason) => lockReasons.push(reason));

    await setVaultSession('user-idle', 'IdleLockSecret#2026');
    expect(getVaultSession('user-idle')).not.toBeNull();

    // scheduleIdleTimer clamps minimum timer delay to 100ms
    await new Promise((r) => setTimeout(r, 145));

    expect(getVaultSession('user-idle')).toBeNull();
    expect(lockReasons).toContain('expired');
    unsubscribe();
  });

  it('shares non-extractable CryptoKey across tabs via BroadcastChannel and locks on cross-tab lock', async () => {
    const MockBC = createMockBroadcastBus();
    vi.stubGlobal('BroadcastChannel', MockBC);

    const savedA = await setVaultSession('user-shared', 'SharedSecret#99');
    const peerChannel = new MockBC('ziphro-vault-session');
    peerChannel.onmessage = (event) => {
      if (event.data?.type === 'REQUEST_VAULT_SESSION' && event.data.userId === 'user-shared') {
        peerChannel.postMessage({
          type: 'VAULT_SESSION_GRANT',
          userId: 'user-shared',
          cryptoKey: savedA.cryptoKey,
          createdAt: savedA.createdAt,
          lastActiveAt: savedA.lastActiveAt,
        });
      }
    };

    // Simulate Tab B fresh RAM state without Tab A's direct map reference
    clearVaultSession({ broadcast: false });
    expect(getVaultSession('user-shared')).toBeNull();

    const resolved = await requestCrossTabVaultSession('user-shared', 250);
    expect(resolved?.userId).toBe('user-shared');
    expect(resolved?.cryptoKey.extractable).toBe(false);
    expect(sessionStorage.length).toBe(0);

    // Cross-tab lock clears RAM and notifies in-page listeners
    const reasons: VaultLockReason[] = [];
    const unsub = subscribeVaultLock((r) => reasons.push(r));
    const cleanupSync = initVaultSessionSync();
    const locker = new MockBC('ziphro-vault-session');
    locker.postMessage({ type: 'VAULT_SESSION_LOCKED', reason: 'signout' });

    await new Promise((r) => setTimeout(r, 25));

    expect(getVaultSession('user-shared')).toBeNull();
    expect(reasons).toContain('cross-tab');

    unsub();
    locker.close();
    peerChannel.close();
    cleanupSync();
  });

  it('rejects any extractable CryptoKey received over BroadcastChannel', async () => {
    const MockBC = createMockBroadcastBus();
    vi.stubGlobal('BroadcastChannel', MockBC);

    const extractableKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );

    const maliciousPeer = new MockBC('ziphro-vault-session');
    maliciousPeer.onmessage = (event) => {
      if (event.data?.type === 'REQUEST_VAULT_SESSION') {
        maliciousPeer.postMessage({
          type: 'VAULT_SESSION_GRANT',
          userId: 'user-victim',
          cryptoKey: extractableKey,
          createdAt: Date.now(),
          lastActiveAt: Date.now(),
        });
      }
    };

    const resolved = await requestCrossTabVaultSession('user-victim', 80);
    expect(resolved).toBeNull();
    expect(getVaultSession('user-victim')).toBeNull();

    maliciousPeer.close();
  });
});

describe('vaultClient v2 AAD decryption with non-extractable CryptoKey', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', createMemoryStorage());
    clearVaultSession({ broadcast: false });
  });

  afterEach(() => {
    clearVaultSession({ broadcast: false });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('decrypts v2 AAD-bound vault, caches non-extractable CryptoKey in RAM, and round-trips encryptVaultPayload', async () => {
    const userId = 'e509b12a-051e-48f1-8516-6b41d26a2681';
    const password = 'VaultPassword#2026';
    const revision = 3;
    const bundle: TaskBundle = {
      tasks: [
        {
          id: 't1',
          description: 'Verify analytics AAD decryption',
          priority: 'high',
          status: 'completed',
          tags: ['qa'],
          created_at: '2026-11-10T10:00:00.000Z',
          updated_at: '2026-11-11T10:00:00.000Z',
          completed_at: '2026-11-11T10:00:00.000Z',
          device_id: 'web',
          vector_clock: { web: 2 },
        },
      ],
      schema_version: '2',
      exported_at: '2026-11-11T10:00:00.000Z',
    };

    const encryptedBlob = await encrypt(JSON.stringify(bundle), password, {
      userId,
      revision,
      version: 2,
    });

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            encrypted_blob: encryptedBlob,
            revision,
            device_id: 'dev-web-1',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    // First unlock (e.g. Dashboard): derives & stores non-extractable CryptoKey in RAM
    const first = await fetchAndDecryptUserVault({
      accessToken: 'jwt-1',
      userId,
      password,
    });

    expect(first.revision).toBe(revision);
    expect(first.deviceId).toBe('dev-web-1');
    expect(first.bundle?.tasks).toHaveLength(1);
    expect(first.bundle?.tasks[0].description).toBe('Verify analytics AAD decryption');
    expect(first.session.cryptoKey.extractable).toBe(false);
    expect(sessionStorage.length).toBe(0);

    // Second unlock (e.g. navigating to Analytics/Settings) uses RAM CryptoKey without password!
    const second = await fetchAndDecryptUserVault({
      accessToken: 'jwt-1',
      userId,
      cryptoKey: first.session.cryptoKey,
    });

    expect(second.bundle?.tasks).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Roundtrip encryptVaultPayload using RAM CryptoKey and verify decrypt with password
    const { blob: nextBlob, payloadHash } = await encryptVaultPayload({
      plaintext: JSON.stringify(bundle),
      userId,
      cryptoKey: first.session.cryptoKey,
      revision: 4,
    });
    expect(nextBlob.revision).toBe(4);
    expect(nextBlob.version).toBe('2');
    expect(payloadHash).toMatch(/^[a-f0-9]{64}$/);

    const decryptedWithPassword = await decrypt(nextBlob, password, {
      userId,
      revision: 4,
      version: 2,
    });
    expect(JSON.parse(decryptedWithPassword).tasks[0].id).toBe('t1');
  });

  it('throws VaultDecryptError on wrong master password', async () => {
    const userId = 'usr-wrong-pass';
    const encryptedBlob = await encrypt(
      JSON.stringify({ tasks: [], schema_version: '2', exported_at: '2026-11-11T00:00:00.000Z' }),
      'RealPassword!1',
      { userId, revision: 1, version: 2 }
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { encrypted_blob: encryptedBlob, revision: 1, device_id: 'dev-1' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    await expect(
      fetchAndDecryptUserVault({
        accessToken: 'jwt-1',
        userId,
        password: 'WrongPassword!2',
      })
    ).rejects.toBeInstanceOf(VaultDecryptError);
  });

  it('throws VaultRequestError on 500 HTTP failures rather than VaultDecryptError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ success: false, error: { message: 'Upstream timeout' } }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const errPromise = fetchAndDecryptUserVault({
      accessToken: 'jwt-1',
      userId: 'usr-net-err',
      password: 'RealPassword!1',
    });

    await expect(errPromise).rejects.toBeInstanceOf(VaultRequestError);
    await expect(errPromise).rejects.toMatchObject({
      name: 'VaultRequestError',
      message: 'Upstream timeout',
      status: 503,
    });
    await expect(errPromise).rejects.not.toBeInstanceOf(VaultDecryptError);
  });
});
