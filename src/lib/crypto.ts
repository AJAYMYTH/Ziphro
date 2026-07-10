export interface EncryptedBlob {
  version: '1' | '2';
  iterations?: number;
  salt: string;       // Base64
  iv: string;         // Base64
  ciphertext: string; // Base64
  authTag: string;    // Base64
}

const KEY_LENGTH = 32; // 256 bits

// Helper to convert Uint8Array to Base64
function uint8ArrayToBase64(arr: Uint8Array): string {
  const binString = Array.from(arr, byte => String.fromCharCode(byte)).join('');
  return btoa(binString);
}

// Helper to convert Base64 to Uint8Array
function base64ToUint8Array(str: string): Uint8Array {
  const binString = atob(str);
  return Uint8Array.from(binString, char => char.charCodeAt(0));
}

// Key derivation PBKDF2
async function deriveMasterKey(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const passwordBytes = encoder.encode(password);
  
  const pbkdf2Key = await window.crypto.subtle.importKey(
    'raw',
    passwordBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  
  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: iterations,
      hash: 'SHA-256'
    },
    pbkdf2Key,
    KEY_LENGTH * 8 // key size in bits
  );
  
  return new Uint8Array(derivedBits);
}

// Legacy derivation: Derive encryption key via HKDF-like SHA-256 digest of masterKey + label
async function deriveEncryptionKeyLegacy(masterKey: Uint8Array): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const labelBytes = encoder.encode('taskair-encryption');
  const combined = new Uint8Array(masterKey.length + labelBytes.length);
  combined.set(masterKey, 0);
  combined.set(labelBytes, masterKey.length);
  
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', combined);
  return new Uint8Array(hashBuffer);
}

// Modern HKDF derivation: Derive encryption key via Web Crypto native HKDF
async function deriveEncryptionKeyHKDF(masterKey: Uint8Array): Promise<CryptoKey> {
  const hkdfKey = await window.crypto.subtle.importKey('raw', masterKey, 'HKDF', false, ['deriveKey']);
  return window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: new TextEncoder().encode('taskair-encryption'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt plaintext using AES-256-GCM with a PBKDF2-derived key.
 * Produces an EncryptedBlob compatible with Node's crypto library.
 */
export async function encrypt(plaintext: string, password: string): Promise<EncryptedBlob> {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12)); // 12-byte IV
  
  const masterKey = await deriveMasterKey(password, salt, 600000);
  const encKey = await deriveEncryptionKeyHKDF(masterKey);
  
  const encoder = new TextEncoder();
  const plaintextBytes = encoder.encode(plaintext);
  
  const encryptedBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv,
      tagLength: 128 // 16 bytes
    },
    encKey,
    plaintextBytes
  );
  
  const encryptedBytes = new Uint8Array(encryptedBuffer);
  
  // In Web Crypto, the authentication tag is appended at the end of the ciphertext.
  // We extract the last 16 bytes as authTag, and the preceding bytes as ciphertext.
  const ciphertextBytes = encryptedBytes.slice(0, -16);
  const authTagBytes = encryptedBytes.slice(-16);
  
  return {
    version: '2',
    iterations: 600000,
    salt: uint8ArrayToBase64(salt),
    iv: uint8ArrayToBase64(iv),
    ciphertext: uint8ArrayToBase64(ciphertextBytes),
    authTag: uint8ArrayToBase64(authTagBytes)
  };
}

/**
 * Decrypt an EncryptedBlob back to plaintext.
 * Throws an error if authentication fails (wrong password).
 */
export async function decrypt(blob: EncryptedBlob, password: string): Promise<string> {
  const salt = base64ToUint8Array(blob.salt);
  const iv = base64ToUint8Array(blob.iv);
  const ciphertextBytes = base64ToUint8Array(blob.ciphertext);
  const authTagBytes = base64ToUint8Array(blob.authTag);
  
  // Reconstruct the encrypted buffer (ciphertext + authTag) for Web Crypto Subtle
  const encryptedBytes = new Uint8Array(ciphertextBytes.length + authTagBytes.length);
  encryptedBytes.set(ciphertextBytes, 0);
  encryptedBytes.set(authTagBytes, ciphertextBytes.length);
  
  const isV2 = blob.version === '2';
  const iterations = isV2 ? (blob.iterations || 600000) : 100000;
  
  const masterKey = await deriveMasterKey(password, salt, iterations);
  
  let encKey: CryptoKey;
  if (isV2) {
    encKey = await deriveEncryptionKeyHKDF(masterKey);
  } else {
    const encKeyBytes = await deriveEncryptionKeyLegacy(masterKey);
    encKey = await window.crypto.subtle.importKey(
      'raw',
      encKeyBytes,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );
  }
  
  const decryptedBuffer = await window.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv,
      tagLength: 128
    },
    encKey,
    encryptedBytes
  );
  
  const decoder = new TextDecoder();
  return decoder.decode(decryptedBuffer);
}

/**
 * Compute SHA-256 checksum of a string.
 */
export async function checksum(plaintext: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(plaintext);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}
