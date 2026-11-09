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
 * CLI encryption helper: binds device/user metadata into AES-256-GCM AAD.
 */
export async function encrypt(
  plaintext: string,
  passphraseOrKey: string | Uint8Array,
  meta?: EnvelopeMetadata
): Promise<EncryptedBlob> {
  let encKey: Uint8Array;

  if (typeof passphraseOrKey === 'string') {
    const salt = meta?.userId || 'taskair-cli-user';
    const keys = await deriveAccountKeys(passphraseOrKey, salt);
    encKey = keys.encKey;
  } else {
    encKey = passphraseOrKey;
  }

  const envelope: EnvelopeMetadata = meta || {
    userId: 'cli',
    revision: 1,
    version: 2,
  };

  return encryptWithAAD(plaintext, encKey, envelope);
}

/**
 * CLI decryption helper: verifies AAD with fallback to legacy.
 */
export async function decrypt(
  blob: EncryptedBlob,
  passphraseOrKey: string | Uint8Array,
  meta?: EnvelopeMetadata
): Promise<string> {
  if (typeof passphraseOrKey !== 'string') {
    return decryptWithAAD(blob, passphraseOrKey, meta);
  }

  try {
    const salt = meta?.userId || 'taskair-cli-user';
    const keys = await deriveAccountKeys(passphraseOrKey, salt);
    return await decryptWithAAD(blob, keys.encKey, meta);
  } catch {
    return legacyDecrypt(blob, passphraseOrKey, meta);
  }
}
