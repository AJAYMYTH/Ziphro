import {
  pbkdf2Sync,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from 'crypto';

const PBKDF2_ITERATIONS = 100_000;
const KEY_LENGTH = 32; // 256 bits
const SALT_LENGTH = 16;
const IV_LENGTH = 16;

export interface EncryptedBlob {
  version: '1';
  salt: string;       // Base64
  iv: string;         // Base64
  ciphertext: string; // Base64
  authTag: string;    // Base64
}

function deriveMasterKey(password: string, salt: Buffer): Buffer {
  return pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_LENGTH, 'sha256');
}

function deriveEncryptionKey(masterKey: Buffer): Buffer {
  const hash = createHash('sha256');
  hash.update(masterKey);
  hash.update('taskair-encryption');
  return hash.digest();
}

export function encrypt(plaintext: string, password: string): EncryptedBlob {
  const salt = randomBytes(SALT_LENGTH);
  const iv = randomBytes(IV_LENGTH);
  const masterKey = deriveMasterKey(password, salt);
  const encKey = deriveEncryptionKey(masterKey);

  const cipher = createCipheriv('aes-256-gcm', encKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    version: '1',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ciphertext: encrypted.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decrypt(blob: EncryptedBlob, password: string): string {
  const salt = Buffer.from(blob.salt, 'base64');
  const iv = Buffer.from(blob.iv, 'base64');
  const ciphertext = Buffer.from(blob.ciphertext, 'base64');
  const authTag = Buffer.from(blob.authTag, 'base64');

  const masterKey = deriveMasterKey(password, salt);
  const encKey = deriveEncryptionKey(masterKey);

  const decipher = createDecipheriv('aes-256-gcm', encKey, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8');
}

export function checksum(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}
