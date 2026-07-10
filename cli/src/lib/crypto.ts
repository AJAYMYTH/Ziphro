import {
  pbkdf2Sync,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
  hkdfSync,
} from 'crypto';
import type { EncryptedBlob } from './types.js';

const KEY_LENGTH = 32; // 256 bits
const SALT_LENGTH = 16;

// ─── Key Derivation ───────────────────────────────────────────────────────────

function deriveMasterKey(password: string, salt: Buffer, iterations: number): Buffer {
  return pbkdf2Sync(password, salt, iterations, KEY_LENGTH, 'sha256');
}

/**
 * Legacy derivation via SHA-256 hash.
 */
function deriveEncryptionKeyLegacy(masterKey: Buffer): Buffer {
  const hash = createHash('sha256');
  hash.update(masterKey);
  hash.update('taskair-encryption');
  return hash.digest();
}

/**
 * Modern derivation via HKDF.
 */
function deriveEncryptionKeyHKDF(masterKey: Buffer): Buffer {
  return hkdfSync(
    'sha256',
    masterKey,
    Buffer.alloc(0),
    Buffer.from('taskair-encryption'),
    KEY_LENGTH
  );
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Encrypt plaintext using AES-256-GCM with PBKDF2-derived key.
 * Produces an EncryptedBlob with salt, iv, ciphertext, and authTag.
 */
export function encrypt(plaintext: string, password: string): EncryptedBlob {
  const salt = randomBytes(SALT_LENGTH);
  const iv = randomBytes(12); // 12-byte IV (P12)
  const masterKey = deriveMasterKey(password, salt, 600000);
  const encKey = deriveEncryptionKeyHKDF(masterKey);

  const cipher = createCipheriv('aes-256-gcm', encKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag(); // 16 bytes

  return {
    version: '2',
    iterations: 600000,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ciphertext: encrypted.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

/**
 * Decrypt an EncryptedBlob back to plaintext.
 * Throws if password is wrong (authTag mismatch).
 */
export function decrypt(blob: EncryptedBlob, password: string): string {
  const salt = Buffer.from(blob.salt, 'base64');
  const iv = Buffer.from(blob.iv, 'base64');
  const ciphertext = Buffer.from(blob.ciphertext, 'base64');
  const authTag = Buffer.from(blob.authTag, 'base64');

  const isV2 = blob.version === '2';
  const iterations = isV2 ? (blob.iterations || 600000) : 100000;

  const masterKey = deriveMasterKey(password, salt, iterations);
  const encKey = isV2 ? deriveEncryptionKeyHKDF(masterKey) : deriveEncryptionKeyLegacy(masterKey);

  const decipher = createDecipheriv('aes-256-gcm', encKey, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8');
}

/**
 * Compute SHA-256 checksum of a string.
 */
export function checksum(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}
