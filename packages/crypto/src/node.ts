import {
  randomBytes,
  pbkdf2,
  hkdf,
  createCipheriv,
  createDecipheriv,
  createHash,
} from 'node:crypto';
import { promisify } from 'node:util';
import type {
  EncryptedBlob,
  EnvelopeMetadata,
  DerivedAccountKeys,
} from '@taskair/types';

const pbkdf2Async = promisify(pbkdf2);
const hkdfAsync = promisify(hkdf);

const KEY_LENGTH = 32; // 256 bits
const PBKDF2_ITERATIONS_V2 = 600_000;
const PBKDF2_ITERATIONS_V1 = 100_000;

/**
 * Derives separated authentication and encryption keys from a user's master passphrase.
 * The master passphrase NEVER leaves the client.
 * 
 * - authSecret: sent to server/Supabase for authentication (HKDF info: 'taskair-auth-v2')
 * - encKey: kept strictly on client for payload encryption (HKDF info: 'taskair-encryption-v2')
 */
export async function deriveAccountKeys(
  passphrase: string,
  emailSalt: string
): Promise<DerivedAccountKeys> {
  const normalizedSalt = Buffer.from(emailSalt.trim().toLowerCase(), 'utf8');
  const masterKey = (await pbkdf2Async(
    passphrase,
    normalizedSalt,
    PBKDF2_ITERATIONS_V2,
    KEY_LENGTH,
    'sha256'
  )) as Buffer;

  const authSecretBuf = (await hkdfAsync(
    'sha256',
    masterKey,
    Buffer.alloc(0),
    Buffer.from('taskair-auth-v2'),
    KEY_LENGTH
  )) as ArrayBuffer;

  const encKeyBuf = (await hkdfAsync(
    'sha256',
    masterKey,
    Buffer.alloc(0),
    Buffer.from('taskair-encryption-v2'),
    KEY_LENGTH
  )) as ArrayBuffer;

  return {
    authSecret: Buffer.from(authSecretBuf).toString('base64'),
    encKey: new Uint8Array(encKeyBuf),
  };
}

/**
 * Format Additional Authenticated Data (AAD) for AES-256-GCM.
 * Binds userId, revision, and protocol version into the cryptographic tag.
 */
export function buildAAD(meta: EnvelopeMetadata): Buffer {
  return Buffer.from(
    JSON.stringify({
      u: meta.userId,
      r: meta.revision,
      v: meta.version ?? 2,
    }),
    'utf8'
  );
}

/**
 * Encrypt plaintext using AES-256-GCM with AAD binding.
 */
export async function encryptWithAAD(
  plaintext: string,
  encKey: Uint8Array,
  meta: EnvelopeMetadata
): Promise<EncryptedBlob> {
  const iv = randomBytes(12); // 12-byte IV standard for AES-GCM
  const salt = randomBytes(16);
  const aad = buildAAD(meta);

  const cipher = createCipheriv('aes-256-gcm', Buffer.from(encKey), iv);
  cipher.setAAD(aad);

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    version: '2',
    iterations: PBKDF2_ITERATIONS_V2,
    revision: meta.revision,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

/**
 * Decrypt an EncryptedBlob using AES-256-GCM with AAD verification.
 * Throws if the authTag or AAD mismatch (tampering or wrong key).
 */
export async function decryptWithAAD(
  blob: EncryptedBlob,
  encKey: Uint8Array,
  meta?: EnvelopeMetadata
): Promise<string> {
  const iv = Buffer.from(blob.iv, 'base64');
  const ciphertext = Buffer.from(blob.ciphertext, 'base64');
  const authTag = Buffer.from(blob.authTag, 'base64');

  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(encKey), iv);
  decipher.setAuthTag(authTag);

  if (blob.version === '2' && meta) {
    const aad = buildAAD({
      userId: meta.userId,
      revision: meta.revision,
      version: meta.version ?? 2,
    });
    decipher.setAAD(aad);
  }

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

/**
 * Legacy V1/V2 password-based encryption for backwards compatibility.
 */
export async function legacyEncrypt(
  plaintext: string,
  password: string,
  meta?: EnvelopeMetadata
): Promise<EncryptedBlob> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);

  const masterKey = (await pbkdf2Async(
    password,
    salt,
    PBKDF2_ITERATIONS_V2,
    KEY_LENGTH,
    'sha256'
  )) as Buffer;

  const encKeyBuf = (await hkdfAsync(
    'sha256',
    masterKey,
    Buffer.alloc(0),
    Buffer.from('taskair-encryption'),
    KEY_LENGTH
  )) as ArrayBuffer;
  const encKey = Buffer.from(encKeyBuf);

  const cipher = createCipheriv('aes-256-gcm', encKey, iv);
  if (meta) {
    cipher.setAAD(buildAAD(meta));
  }

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    version: '2',
    iterations: PBKDF2_ITERATIONS_V2,
    revision: meta?.revision,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

/**
 * Legacy V1/V2 password-based decryption for backwards compatibility.
 */
export async function legacyDecrypt(
  blob: EncryptedBlob,
  password: string,
  meta?: EnvelopeMetadata
): Promise<string> {
  const salt = Buffer.from(blob.salt, 'base64');
  const iv = Buffer.from(blob.iv, 'base64');
  const ciphertext = Buffer.from(blob.ciphertext, 'base64');
  const authTag = Buffer.from(blob.authTag, 'base64');

  const isV2 = blob.version === '2';
  const iterations = isV2 ? blob.iterations || PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;

  const masterKey = (await pbkdf2Async(
    password,
    salt,
    iterations,
    KEY_LENGTH,
    'sha256'
  )) as Buffer;

  let encKey: Buffer;
  if (isV2) {
    const encKeyBuf = (await hkdfAsync(
      'sha256',
      masterKey,
      Buffer.alloc(0),
      Buffer.from('taskair-encryption'),
      KEY_LENGTH
    )) as ArrayBuffer;
    encKey = Buffer.from(encKeyBuf);
  } else {
    // V1 legacy SHA-256 HKDF-like digest
    const hash = createHash('sha256');
    hash.update(masterKey);
    hash.update('taskair-encryption');
    encKey = hash.digest();
  }

  const decipher = createDecipheriv('aes-256-gcm', encKey, iv);
  decipher.setAuthTag(authTag);

  if (isV2 && meta) {
    try {
      decipher.setAAD(buildAAD(meta));
    } catch {
      // If legacy v2 without AAD, continue
    }
  }

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

/**
 * Computes SHA-256 checksum of a string.
 */
export function checksum(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}
