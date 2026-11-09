import { homedir } from 'os';
import { join } from 'path';
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync, statSync } from 'fs';
import type { Credentials, AuthInfo } from './types.js';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
let keytar: any = null;
try {
  keytar = require('keytar');
} catch (err) {
  // keytar not available
}

const SERVICE_NAME = 'taskair-cli';

const TASKAIR_DIR = join(homedir(), '.taskair');
const CREDENTIALS_FILE = join(TASKAIR_DIR, 'credentials');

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
 * Read credentials from ~/.taskair/credentials
 */
export function readCredentials(): Credentials | null {
  ensureTaskairDir();
  if (!existsSync(CREDENTIALS_FILE)) return null;

  try {
    const content = readFileSync(CREDENTIALS_FILE, 'utf8');
    const raw = parseIni(content);
    const rawExpires = raw.expires_at ? parseInt(raw.expires_at, 10) : undefined;
    const email = raw.email || '';
    let password = raw.password || undefined;

    if (email && keytar) {
      try {
        const keychainPassword = keytar.getPasswordSync(SERVICE_NAME, email);
        if (keychainPassword) {
          password = keychainPassword;
        }
      } catch (err) {
        // Fallback to INI password or warn
      }
    }

    return {
      api_url: raw.api_url || 'https://api-taskair.vercel.app',
      email: email,
      access_token: raw.access_token || undefined,
      refresh_token: raw.refresh_token || undefined,
      expires_at: rawExpires && !isNaN(rawExpires) ? rawExpires : undefined,
      device_id: raw.device_id || undefined,
      password: password,
    };
  } catch {
    return null;
  }
}

/**
 * Write credentials to ~/.taskair/credentials (chmod 600)
 */
export function writeCredentials(creds: Credentials): void {
  ensureTaskairDir();
  
  let passwordToWrite = creds.password;
  let warnPlaintext = false;

  if (creds.email && creds.password) {
    if (keytar) {
      try {
        keytar.setPasswordSync(SERVICE_NAME, creds.email, creds.password);
        passwordToWrite = undefined; // Do not write password to the flat file
      } catch (err) {
        warnPlaintext = true;
      }
    } else {
      warnPlaintext = true;
    }
  }

  if (warnPlaintext && creds.password) {
    console.warn('\n⚠️ WARNING: Secure OS Keychain (keytar) is not available. Saving password in plaintext in credentials file.');
  }

  const data: Record<string, string | number | undefined> = {
    api_url: creds.api_url,
    email: creds.email,
    access_token: creds.access_token,
    refresh_token: creds.refresh_token,
    expires_at: creds.expires_at,
    device_id: creds.device_id,
    password: passwordToWrite,
  };

  try {
    writeFileSync(CREDENTIALS_FILE, toIni(data), { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    // Windows/Fallback
    writeFileSync(CREDENTIALS_FILE, toIni(data), { encoding: 'utf8' });
  }

  try {
    chmodSync(CREDENTIALS_FILE, 0o600);
  } catch {
    // chmod may not work on Windows — acceptable
  }
}

/**
 * Clear all auth tokens from credentials (keep email/api_url)
 */
export function clearTokens(): void {
  const creds = readCredentials();
  if (!creds) return;
  
  if (creds.email && keytar) {
    try {
      keytar.deletePasswordSync(SERVICE_NAME, creds.email);
    } catch {
      // ignore
    }
  }

  writeCredentials({
    ...creds,
    access_token: undefined,
    refresh_token: undefined,
    expires_at: undefined,
    device_id: undefined,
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

  return {
    email: creds.email,
    deviceId: creds.device_id ?? 'default',
    accessToken: creds.access_token,
    apiUrl: creds.api_url,
    expiresAt: creds.expires_at ?? 0,
    password: creds.password,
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
