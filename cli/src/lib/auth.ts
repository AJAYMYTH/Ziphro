import { homedir, hostname, userInfo } from 'os';
import { join } from 'path';
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync, statSync } from 'fs';
import { randomBytes, createCipheriv, createDecipheriv, pbkdf2Sync, hkdfSync } from 'crypto';
import type { Credentials, AuthInfo } from './types.js';

const TASKAIR_DIR = join(homedir(), '.taskair');
const CREDENTIALS_FILE = join(TASKAIR_DIR, 'credentials');
const SEED_FILE = join(TASKAIR_DIR, '.seed');

// ─── Directory Bootstrap ──────────────────────────────────────────────────────

function ensureTaskairDir(): void {
  if (existsSync(TASKAIR_DIR)) {
    try {
      const stat = statSync(TASKAIR_DIR);
      if (!stat.isDirectory()) {
        throw new Error(`Path ${TASKAIR_DIR} exists but is not a directory.`);
      }
    } catch (err) {
      if ((err as any).code !== 'ENOENT') {
        throw err;
      }
    }
    return;
  }
  try {
    mkdirSync(TASKAIR_DIR, { recursive: true, mode: 0o700 });
  } catch (err) {
    if ((err as any).code !== 'EEXIST') {
      throw err;
    }
  }
}

// ─── Machine-Bound Local Encryption ───────────────────────────────────────────

/**
 * Derives a machine-unique 256-bit AES key bound to the local OS user and machine seed.
 * Protects tokens and vault keys at rest without storing plain text on disk.
 */
function getMachineKey(): Buffer {
  ensureTaskairDir();
  let seed: Buffer;

  if (existsSync(SEED_FILE)) {
    try {
      seed = readFileSync(SEED_FILE);
      if (seed.length < 32) throw new Error('Invalid seed length');
    } catch {
      seed = randomBytes(32);
      writeFileSync(SEED_FILE, seed, { mode: 0o600 });
    }
  } else {
    seed = randomBytes(32);
    try {
      writeFileSync(SEED_FILE, seed, { mode: 0o600 });
    } catch {
      writeFileSync(SEED_FILE, seed);
    }
  }

  const user = userInfo?.()?.username || 'user';
  const host = hostname() || 'local';
  const info = `taskair-vault-v2-${user}-${host}-${process.platform}`;

  return Buffer.from(hkdfSync('sha256', seed, Buffer.alloc(0), Buffer.from(info), 32));
}

/**
 * Encrypt sensitive secret using machine-bound AES-256-GCM.
 */
function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  try {
    const key = getMachineKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `enc:v1:${iv.toString('hex')}:${ciphertext.toString('hex')}:${tag.toString('hex')}`;
  } catch {
    return plaintext;
  }
}

/**
 * Decrypt sensitive secret. Falls back gracefully if already plaintext.
 */
function decryptSecret(value?: string): string | undefined {
  if (!value) return undefined;
  if (!value.startsWith('enc:v1:')) {
    return value; // Plaintext legacy fallback
  }

  try {
    const parts = value.split(':');
    if (parts.length !== 5) return undefined;
    const iv = Buffer.from(parts[2], 'hex');
    const ciphertext = Buffer.from(parts[3], 'hex');
    const tag = Buffer.from(parts[4], 'hex');

    const key = getMachineKey();
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return undefined;
  }
}

/**
 * Derives a 32-byte vault encryption key from a master passphrase and email.
 */
function deriveVaultKeySync(passphrase: string, email: string): string {
  const normalizedSalt = Buffer.from(email.trim().toLowerCase(), 'utf8');
  const masterKey = pbkdf2Sync(passphrase, normalizedSalt, 600_000, 32, 'sha256');
  const encKey = hkdfSync('sha256', masterKey, Buffer.alloc(0), Buffer.from('taskair-encryption-v2'), 32);
  return Buffer.from(encKey).toString('base64');
}

// ─── INI Helpers ─────────────────────────────────────────────────────────────

function parseIni(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#') || trimmed.startsWith(';') || trimmed.startsWith('[') || !trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    result[key] = value;
  }
  return result;
}

function toIni(data: Record<string, string | number | undefined>): string {
  const lines = ['[default]'];
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined && value !== '') {
      lines.push(`${key} = ${value}`);
    }
  }
  return lines.join('\n') + '\n';
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Read credentials from ~/.taskair/credentials.
 * Decrypts encrypted fields and automatically migrates legacy plaintext files.
 */
export function readCredentials(): Credentials | null {
  ensureTaskairDir();
  if (!existsSync(CREDENTIALS_FILE)) return null;

  try {
    const content = readFileSync(CREDENTIALS_FILE, 'utf8');
    const raw = parseIni(content);
    const rawExpires = raw.expires_at ? parseInt(raw.expires_at, 10) : undefined;
    const email = raw.email || '';

    // Decrypt encrypted fields
    const accessToken = decryptSecret(raw.access_token);
    const refreshToken = decryptSecret(raw.refresh_token);
    let vaultKey = decryptSecret(raw.vault_key);

    // Auto-migration: if legacy plaintext password is found on disk, derive vault key & scrub password immediately
    if (raw.password) {
      if (!vaultKey && email) {
        vaultKey = deriveVaultKeySync(raw.password, email);
      }
      // Re-write file immediately without plaintext password
      writeCredentials({
        api_url: raw.api_url || 'https://api-taskair.vercel.app',
        email,
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: rawExpires,
        device_id: raw.device_id,
        vault_key: vaultKey,
        // Password is purposefully omitted so it is wiped from disk
      });
    }

    return {
      api_url: raw.api_url || 'https://api-taskair.vercel.app',
      email: email,
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_at: rawExpires && !isNaN(rawExpires) ? rawExpires : undefined,
      device_id: raw.device_id || undefined,
      vault_key: vaultKey,
    };
  } catch {
    return null;
  }
}

/**
 * Write credentials to ~/.taskair/credentials (mode 0600).
 * SENSITIVE FIELDS (access_token, refresh_token, vault_key) are encrypted at rest with AES-256-GCM.
 * NEVER stores plain text master passwords on disk.
 */
export function writeCredentials(creds: Credentials): void {
  ensureTaskairDir();

  let vaultKeyToWrite = creds.vault_key;

  // If password was provided in memory, derive vault key instead of saving password
  if (creds.password && creds.email && !vaultKeyToWrite) {
    vaultKeyToWrite = deriveVaultKeySync(creds.password, creds.email);
  }

  // Encrypt sensitive secrets before writing to disk
  const encryptedAccessToken = creds.access_token ? encryptSecret(creds.access_token) : undefined;
  const encryptedRefreshToken = creds.refresh_token ? encryptSecret(creds.refresh_token) : undefined;
  const encryptedVaultKey = vaultKeyToWrite ? encryptSecret(vaultKeyToWrite) : undefined;

  const data: Record<string, string | number | undefined> = {
    api_url: creds.api_url,
    email: creds.email,
    device_id: creds.device_id,
    expires_at: creds.expires_at,
    access_token: encryptedAccessToken,
    refresh_token: encryptedRefreshToken,
    vault_key: encryptedVaultKey,
    // Note: 'password' is intentionally NOT in data — never stored in plain text
  };

  try {
    writeFileSync(CREDENTIALS_FILE, toIni(data), { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    writeFileSync(CREDENTIALS_FILE, toIni(data), { encoding: 'utf8' });
  }

  try {
    chmodSync(CREDENTIALS_FILE, 0o600);
  } catch {
    // Windows permissions fallback
  }
}

/**
 * Clear all auth tokens from credentials (keep email/api_url)
 */
export function clearTokens(): void {
  const creds = readCredentials();
  if (!creds) return;

  writeCredentials({
    ...creds,
    access_token: undefined,
    refresh_token: undefined,
    expires_at: undefined,
    device_id: undefined,
    vault_key: undefined,
    password: undefined,
  });
}

/**
 * Get authenticated user info or throw if not logged in.
 */
export function requireAuth(): AuthInfo {
  const creds = readCredentials();

  if (!creds || !creds.access_token) {
    throw new Error('Not authenticated. Run `taskair login` first.');
  }

  if (creds.expires_at && Date.now() / 1000 > creds.expires_at) {
    throw new Error('Session expired. Run `taskair login` to re-authenticate.');
  }

  const vaultKeyBuf = creds.vault_key ? Buffer.from(creds.vault_key, 'base64') : undefined;

  return {
    email: creds.email,
    deviceId: creds.device_id ?? 'default',
    accessToken: creds.access_token,
    apiUrl: creds.api_url,
    expiresAt: creds.expires_at ?? 0,
    password: vaultKeyBuf ? vaultKeyBuf.toString('hex') : undefined,
    vaultKey: vaultKeyBuf ? new Uint8Array(vaultKeyBuf) : undefined,
  };
}

/**
 * Check if user is currently logged in.
 */
export function readAuth(): AuthInfo | null {
  try {
    return requireAuth();
  } catch {
    return null;
  }
}

export function isLoggedIn(): boolean {
  try {
    requireAuth();
    return true;
  } catch {
    return false;
  }
}

export { TASKAIR_DIR, CREDENTIALS_FILE };
