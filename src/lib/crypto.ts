import {
  deriveAccountKeys,
  deriveVaultCryptoKey,
  importVaultCryptoKey,
  encryptWithAAD,
  decryptWithAAD,
  checksum,
  legacyDecrypt,
} from '@ziphro/crypto';
import type { EncryptedBlob, EnvelopeMetadata, DerivedAccountKeys } from '@ziphro/types';

export type { EncryptedBlob, EnvelopeMetadata, DerivedAccountKeys };
export {
  deriveAccountKeys,
  deriveVaultCryptoKey,
  importVaultCryptoKey,
  encryptWithAAD,
  decryptWithAAD,
  checksum,
};

/**
 * High-level encryption helper for web and API usage.
 * Automatically derives the encryption key if a passphrase is provided,
 * and binds userId & revision into the AES-256-GCM AAD.
 */
export async function encrypt(
  plaintext: string,
  passphraseOrKey: string | Uint8Array | CryptoKey,
  meta?: EnvelopeMetadata
): Promise<EncryptedBlob> {
  let encKey: Uint8Array | CryptoKey;

  if (typeof passphraseOrKey === 'string') {
    // Derive isolated encryption key using email salt or userId
    const salt = meta?.userId || 'ziphro-default-user';
    const keys = await deriveAccountKeys(passphraseOrKey, salt);
    encKey = keys.encKey;
  } else {
    encKey = passphraseOrKey;
  }

  const envelope: EnvelopeMetadata = meta || {
    userId: 'default',
    revision: 1,
    version: 2,
  };

  return encryptWithAAD(plaintext, encKey, envelope);
}

/**
 * High-level decryption helper for web and API usage.
 * Attempts AES-GCM with AAD first, falling back to legacy decrypt for v1/unbound blobs.
 */
export async function decrypt(
  blob: EncryptedBlob,
  passphraseOrKey: string | Uint8Array | CryptoKey,
  meta?: EnvelopeMetadata
): Promise<string> {
  if (typeof passphraseOrKey !== 'string') {
    return decryptWithAAD(blob, passphraseOrKey, meta);
  }

  // Attempt modern AAD decryption with derived encKey
  try {
    const salt = meta?.userId || 'ziphro-default-user';
    const keys = await deriveAccountKeys(passphraseOrKey, salt);
    return await decryptWithAAD(blob, keys.encKey, meta);
  } catch {
    // Fall back to legacy decryption (v1 or unauthenticated AAD)
    return legacyDecrypt(blob, passphraseOrKey, meta);
  }
}
