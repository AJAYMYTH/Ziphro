import {
  encrypt,
  decrypt,
  checksum,
  deriveVaultCryptoKey,
  type EncryptedBlob,
  type EnvelopeMetadata,
} from './crypto';
import type { TaskBundle } from './types';
import { setVaultSession, type VaultSessionData } from './vaultSession';

export class VaultDecryptError extends Error {
  constructor(message: string = 'Failed to decrypt vault. Incorrect master password?') {
    super(message);
    this.name = 'VaultDecryptError';
  }
}

export class VaultRequestError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'VaultRequestError';
    this.status = status;
  }
}

export interface FetchVaultParams {
  accessToken: string;
  userId: string;
  password?: string;
  cryptoKey?: CryptoKey;
  signal?: AbortSignal;
}

export interface DecryptedVaultResult {
  bundle: TaskBundle | null;
  plaintext: string | null;
  revision: number;
  deviceId: string | null;
  session: VaultSessionData;
}

/**
 * Fetches the user's encrypted vault via `GET /api/v1/tasks`, decrypts it with
 * v2 AAD metadata (`{ userId, revision, version: 2 }`), and caches ONLY a
 * non-extractable `CryptoKey` (`extractable: false`) in JS RAM—never retaining
 * the plaintext master password or writing keys to browser storage.
 */
export async function fetchAndDecryptUserVault(params: FetchVaultParams): Promise<DecryptedVaultResult> {
  const { accessToken, userId, password, cryptoKey: existingCryptoKey, signal } = params;

  if (!existingCryptoKey && !password) {
    throw new VaultDecryptError('Master password required to unlock vault.');
  }

  let res: Response;
  try {
    res = await fetch('/api/v1/tasks', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error loading vault';
    throw new VaultRequestError(msg);
  }

  if (res.status === 404) {
    const session = await setVaultSession(userId, existingCryptoKey ?? password!);
    return { bundle: null, plaintext: null, revision: 0, deviceId: null, session };
  }

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new VaultRequestError(
      errJson.error?.message || `Failed to download tasks: ${res.status}`,
      res.status
    );
  }

  const json = await res.json();
  if (!json.success || !json.data?.encrypted_blob) {
    const session = await setVaultSession(userId, existingCryptoKey ?? password!);
    return {
      bundle: null,
      plaintext: null,
      revision: json.data?.revision || 0,
      deviceId: json.data?.device_id || null,
      session,
    };
  }

  const rev: number = json.data.revision || 1;
  const blob = json.data.encrypted_blob as EncryptedBlob;
  const meta: EnvelopeMetadata = {
    userId,
    revision: rev,
    version: 2,
  };

  let plaintext = '';
  let resolvedKey: CryptoKey | undefined = existingCryptoKey;

  if (resolvedKey) {
    try {
      plaintext = await decrypt(blob, resolvedKey, meta);
    } catch {
      resolvedKey = undefined;
      if (!password) {
        throw new VaultDecryptError('Failed to decrypt vault with active session key.');
      }
    }
  }

  if (!plaintext) {
    try {
      if (blob.version === '2' || !blob.version) {
        const candidateKey = await deriveVaultCryptoKey(password!, userId);
        try {
          plaintext = await decrypt(blob, candidateKey, meta);
          resolvedKey = candidateKey;
        } catch {
          // Fall back to legacy v1/unbound decryption using password, then import v2 key for subsequent saves
          plaintext = await decrypt(blob, password!, meta);
          resolvedKey = candidateKey;
        }
      } else {
        plaintext = await decrypt(blob, password!, meta);
        resolvedKey = await deriveVaultCryptoKey(password!, userId);
      }
    } catch {
      throw new VaultDecryptError('Failed to decrypt vault. Incorrect master password?');
    }
  }

  let bundle: TaskBundle;
  try {
    bundle = JSON.parse(plaintext) as TaskBundle;
  } catch {
    throw new VaultDecryptError('Decrypted vault payload is corrupted or invalid JSON.');
  }

  const session = await setVaultSession(userId, resolvedKey!);
  return {
    bundle,
    plaintext,
    revision: rev,
    deviceId: json.data.device_id || null,
    session,
  };
}

/**
 * Encrypts a plaintext TaskBundle using a RAM-only non-extractable `CryptoKey`
 * (or transient password, e.g., during Key Rotation), returning the `v2` AAD-bound
 * blob and ciphertext SHA-256 checksum.
 */
export async function encryptVaultPayload(params: {
  plaintext: string;
  userId: string;
  cryptoKey?: CryptoKey;
  password?: string;
  revision: number;
}): Promise<{ blob: EncryptedBlob; payloadHash: string }> {
  const { plaintext, userId, cryptoKey, password, revision } = params;
  const keyOrPassword: CryptoKey | string | undefined = cryptoKey ?? password;
  if (!keyOrPassword) {
    throw new VaultDecryptError('Vault is locked. Please enter your master password.');
  }

  const blob = await encrypt(plaintext, keyOrPassword, {
    userId,
    revision,
    version: 2,
  });
  const payloadHash = await checksum(blob.ciphertext);

  return { blob, payloadHash };
}
