import type {
  EncryptedBlob,
  EnvelopeMetadata,
  DerivedAccountKeys,
} from '@taskair/types';

const KEY_LENGTH = 32; // 256 bits
const PBKDF2_ITERATIONS_V2 = 600_000;
const PBKDF2_ITERATIONS_V1 = 100_000;

function uint8ArrayToBase64(arr: Uint8Array): string {
  const binString = Array.from(arr, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binString);
}

function base64ToUint8Array(str: string): Uint8Array {
  const binString = atob(str);
  return Uint8Array.from(binString, (char) => char.charCodeAt(0));
}

function getSubtleCrypto(): SubtleCrypto {
  const c = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('Web Crypto Subtle is not available in this environment.');
  }
  return c.subtle;
}

function getRandomValues(arr: Uint8Array): Uint8Array {
  const c = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;
  return c.getRandomValues(arr);
}

/**
 * Derives separated authentication and encryption keys client-side via Web Crypto Subtle.
 */
export async function deriveAccountKeys(
  passphrase: string,
  emailSalt: string
): Promise<DerivedAccountKeys> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const normalizedSalt = encoder.encode(emailSalt.trim().toLowerCase());
  const passphraseBytes = encoder.encode(passphrase);

  const pbkdf2Key = await subtle.importKey(
    'raw',
    passphraseBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const masterBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: normalizedSalt,
      iterations: PBKDF2_ITERATIONS_V2,
      hash: 'SHA-256',
    },
    pbkdf2Key,
    KEY_LENGTH * 8
  );

  const hkdfKey = await subtle.importKey(
    'raw',
    masterBits,
    'HKDF',
    false,
    ['deriveBits']
  );

  const authBits = await subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: encoder.encode('taskair-auth-v2'),
    },
    hkdfKey,
    KEY_LENGTH * 8
  );

  const encBits = await subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: encoder.encode('taskair-encryption-v2'),
    },
    hkdfKey,
    KEY_LENGTH * 8
  );

  return {
    authSecret: uint8ArrayToBase64(new Uint8Array(authBits)),
    encKey: new Uint8Array(encBits),
  };
}

export function buildAADBytes(meta: EnvelopeMetadata): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({
      u: meta.userId,
      r: meta.revision,
      v: meta.version ?? 2,
    })
  );
}

/**
 * Encrypt plaintext using AES-256-GCM with AAD via Web Crypto Subtle.
 */
export async function encryptWithAAD(
  plaintext: string,
  encKey: Uint8Array,
  meta: EnvelopeMetadata
): Promise<EncryptedBlob> {
  const subtle = getSubtleCrypto();
  const iv = getRandomValues(new Uint8Array(12));
  const salt = getRandomValues(new Uint8Array(16));
  const aad = buildAADBytes(meta);

  const cryptoKey = await subtle.importKey(
    'raw',
    encKey,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const plaintextBytes = new TextEncoder().encode(plaintext);

  const encryptedBuffer = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv,
      additionalData: aad,
      tagLength: 128,
    },
    cryptoKey,
    plaintextBytes
  );

  const encryptedBytes = new Uint8Array(encryptedBuffer);
  // Web Crypto appends the 16-byte authentication tag at the end of the ciphertext
  const ciphertextBytes = encryptedBytes.slice(0, -16);
  const authTagBytes = encryptedBytes.slice(-16);

  return {
    version: '2',
    iterations: PBKDF2_ITERATIONS_V2,
    revision: meta.revision,
    salt: uint8ArrayToBase64(salt),
    iv: uint8ArrayToBase64(iv),
    ciphertext: uint8ArrayToBase64(ciphertextBytes),
    authTag: uint8ArrayToBase64(authTagBytes),
  };
}

/**
 * Decrypt an EncryptedBlob using AES-256-GCM with AAD verification via Web Crypto Subtle.
 */
export async function decryptWithAAD(
  blob: EncryptedBlob,
  encKey: Uint8Array,
  meta?: EnvelopeMetadata
): Promise<string> {
  const subtle = getSubtleCrypto();
  const iv = base64ToUint8Array(blob.iv);
  const ciphertextBytes = base64ToUint8Array(blob.ciphertext);
  const authTagBytes = base64ToUint8Array(blob.authTag);

  // Recombine ciphertext + authTag for Web Crypto Subtle
  const combined = new Uint8Array(ciphertextBytes.length + authTagBytes.length);
  combined.set(ciphertextBytes, 0);
  combined.set(authTagBytes, ciphertextBytes.length);

  const cryptoKey = await subtle.importKey(
    'raw',
    encKey,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );

  const gcmParams: AesGcmParams = {
    name: 'AES-GCM',
    iv: iv,
    tagLength: 128,
  };

  if (blob.version === '2' && meta) {
    gcmParams.additionalData = buildAADBytes({
      userId: meta.userId,
      revision: meta.revision,
      version: meta.version ?? 2,
    });
  }

  const decryptedBuffer = await subtle.decrypt(gcmParams, cryptoKey, combined);
  return new TextDecoder().decode(decryptedBuffer);
}

/**
 * Legacy decryption supporting V1 and V2 passphrases via Web Crypto.
 */
export async function legacyDecrypt(
  blob: EncryptedBlob,
  password: string
): Promise<string> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const salt = base64ToUint8Array(blob.salt);
  const iv = base64ToUint8Array(blob.iv);
  const ciphertextBytes = base64ToUint8Array(blob.ciphertext);
  const authTagBytes = base64ToUint8Array(blob.authTag);

  const combined = new Uint8Array(ciphertextBytes.length + authTagBytes.length);
  combined.set(ciphertextBytes, 0);
  combined.set(authTagBytes, ciphertextBytes.length);

  const isV2 = blob.version === '2';
  const iterations = isV2 ? blob.iterations || PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;

  const passwordBytes = encoder.encode(password);
  const pbkdf2Key = await subtle.importKey(
    'raw',
    passwordBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const masterBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: iterations,
      hash: 'SHA-256',
    },
    pbkdf2Key,
    KEY_LENGTH * 8
  );

  let cryptoKey: CryptoKey;
  if (isV2) {
    const hkdfKey = await subtle.importKey(
      'raw',
      masterBits,
      'HKDF',
      false,
      ['deriveKey']
    );
    cryptoKey = await subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(0),
        info: encoder.encode('taskair-encryption'),
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
  } else {
    // V1 legacy digest
    const labelBytes = encoder.encode('taskair-encryption');
    const combinedKey = new Uint8Array(masterBits.byteLength + labelBytes.length);
    combinedKey.set(new Uint8Array(masterBits), 0);
    combinedKey.set(labelBytes, masterBits.byteLength);

    const hashBuffer = await subtle.digest('SHA-256', combinedKey);
    cryptoKey = await subtle.importKey(
      'raw',
      hashBuffer,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );
  }

  const decryptedBuffer = await subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv,
      tagLength: 128,
    },
    cryptoKey,
    combined
  );

  return new TextDecoder().decode(decryptedBuffer);
}

/**
 * Computes SHA-256 checksum via Web Crypto Subtle.
 */
export async function checksum(plaintext: string): Promise<string> {
  const subtle = getSubtleCrypto();
  const data = new TextEncoder().encode(plaintext);
  const hashBuffer = await subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}
