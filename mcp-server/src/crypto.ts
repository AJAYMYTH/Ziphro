import {
  deriveAccountKeys,
  encryptWithAAD,
  decryptWithAAD,
  checksum,
  legacyDecrypt,
} from '@taskair/crypto';
import type { EncryptedBlob, EnvelopeMetadata, DerivedAccountKeys } from '@taskair/types';

export type { EncryptedBlob, EnvelopeMetadata, DerivedAccountKeys };
export { deriveAccountKeys, encryptWithAAD, decryptWithAAD, checksum, legacyDecrypt };

/**
 * Normalizes an API secret or passphrase into a 32-byte encryption key (Uint8Array)
 * or returns the string passphrase if it needs PBKDF2/HKDF derivation.
 */
export function normalizeKeyOrSecret(secretOrPass: string | Uint8Array): Uint8Array | string {
  if (secretOrPass instanceof Uint8Array) return secretOrPass;
  if (!secretOrPass || typeof secretOrPass !== 'string') return new Uint8Array(32);

  const trimmed = secretOrPass.trim();

  // If prefixed with ts_live_
  if (trimmed.startsWith('ts_live_')) {
    const hex = trimmed.slice('ts_live_'.length);
    if (hex.length === 64) {
      return new Uint8Array(Buffer.from(hex, 'hex'));
    }
  }

  // If 64 hex characters (32 bytes)
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return new Uint8Array(Buffer.from(trimmed, 'hex'));
  }

  // If base64 32 bytes (43-44 chars)
  if (/^[A-Za-z0-9+/]{43}=?$/.test(trimmed) || /^[A-Za-z0-9+/]{44}$/.test(trimmed)) {
    const buf = Buffer.from(trimmed, 'base64');
    if (buf.length === 32) {
      return new Uint8Array(buf);
    }
  }

  // Otherwise, treat as passphrase string that requires deriveAccountKeys
  return trimmed;
}

/**
 * Async MCP encryption helper with AAD (SEC-05, SEC-06).
 * Accepts raw 32-byte Uint8Array, ts_live_ hex secret, base64 key, or passphrase.
 */
export async function encrypt(
  plaintext: string,
  secretOrPass: string | Uint8Array,
  meta?: EnvelopeMetadata
): Promise<EncryptedBlob> {
  const normalized = normalizeKeyOrSecret(secretOrPass);
  let encKey: Uint8Array;

  if (typeof normalized === 'string') {
    const salt = meta?.userId || 'taskair-mcp-user';
    const keys = await deriveAccountKeys(normalized, salt);
    encKey = keys.encKey;
  } else {
    encKey = normalized;
  }

  const envelope: EnvelopeMetadata = meta || {
    userId: 'mcp',
    revision: 1,
    version: 2,
  };

  return encryptWithAAD(plaintext, encKey, envelope);
}

/**
 * Async MCP decryption helper with AAD verification (SEC-05, SEC-06).
 * Tries the primary userId, and falls back to alternate candidate identities
 * (such as 'mcp', 'default', or unauthenticated legacy) in case the vault was encrypted
 * by CLI (email), Web (UUID), or an earlier MCP session.
 */
export async function decrypt(
  blob: EncryptedBlob,
  secretOrPass: string | Uint8Array,
  meta?: EnvelopeMetadata
): Promise<string> {
  const normalized = normalizeKeyOrSecret(secretOrPass);

  if (normalized instanceof Uint8Array) {
    const candidateUserIds = [
      meta?.userId,
      'mcp',
      'default',
      'cli',
    ].filter((u): u is string => Boolean(u));

    let lastErr: unknown;
    for (const uid of candidateUserIds) {
      try {
        return await decryptWithAAD(blob, normalized, {
          userId: uid,
          revision: meta?.revision ?? 1,
          version: meta?.version ?? 2,
        });
      } catch (err) {
        lastErr = err;
      }
    }

    // Try without AAD just in case v1
    try {
      return await decryptWithAAD(blob, normalized, undefined);
    } catch {
      throw lastErr || new Error('Decryption failed with provided secret.');
    }
  }

  // Fallback for passphrase string
  try {
    const salt = meta?.userId || 'taskair-mcp-user';
    const keys = await deriveAccountKeys(normalized, salt);
    return await decryptWithAAD(blob, keys.encKey, meta);
  } catch {
    return legacyDecrypt(blob, normalized, meta);
  }
}
