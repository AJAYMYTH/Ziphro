import { describe, it, expect } from 'vitest';
import {
  deriveAccountKeys,
  encryptWithAAD,
  decryptWithAAD,
  checksum,
  legacyDecrypt,
} from '../packages/crypto/src/index.js';
import type { EnvelopeMetadata } from '@taskair/types';

describe('Zero-Knowledge Cryptography & AAD (@taskair/crypto)', { timeout: 30000 }, () => {
  const passphrase = 'SuperSecretMasterPassword123!';
  const email = 'user@example.com';
  const meta: EnvelopeMetadata = {
    userId: 'usr_12345678-1234-1234-1234-123456789abc',
    revision: 1,
    version: 2,
  };

  it('SEC-01: derives separated deterministic authSecret and encKey via PBKDF2 (600,000 iter) + HKDF', async () => {
    const keys1 = await deriveAccountKeys(passphrase, email);
    const keys2 = await deriveAccountKeys(passphrase, email);

    expect(keys1.authSecret).toBeDefined();
    expect(keys1.encKey).toBeInstanceOf(Uint8Array);
    expect(keys1.encKey.length).toBe(32); // 256-bit key

    // Deterministic with same passphrase and email
    expect(keys1.authSecret).toBe(keys2.authSecret);
    expect(Buffer.from(keys1.encKey).toString('hex')).toBe(
      Buffer.from(keys2.encKey).toString('hex')
    );

    // Completely different if email salt changes
    const keysOtherEmail = await deriveAccountKeys(passphrase, 'other@example.com');
    expect(keys1.authSecret).not.toBe(keysOtherEmail.authSecret);
    expect(Buffer.from(keys1.encKey).toString('hex')).not.toBe(
      Buffer.from(keysOtherEmail.encKey).toString('hex')
    );

    // Completely different if passphrase changes
    const keysOtherPass = await deriveAccountKeys('DifferentPass123!', email);
    expect(keys1.authSecret).not.toBe(keysOtherPass.authSecret);
  });

  it('SEC-05: encrypts and decrypts with AES-256-GCM and AAD envelope binding', async () => {
    const { encKey } = await deriveAccountKeys(passphrase, email);
    const plaintext = JSON.stringify({
      tasks: [{ id: '1', description: 'Test task', status: 'pending' }],
    });

    const blob = await encryptWithAAD(plaintext, encKey, meta);

    expect(blob.version).toBe('2');
    expect(blob.iterations).toBe(600_000);
    expect(blob.revision).toBe(1);
    expect(blob.iv.length).toBe(16); // 12 bytes base64 = 16 chars
    expect(blob.authTag.length).toBe(24); // 16 bytes base64 = 24 chars

    const decrypted = await decryptWithAAD(blob, encKey, meta);
    expect(decrypted).toBe(plaintext);
  });

  it('SEC-05: fails decryption if revision in AAD is tampered', async () => {
    const { encKey } = await deriveAccountKeys(passphrase, email);
    const plaintext = JSON.stringify({ tasks: [] });
    const blob = await encryptWithAAD(plaintext, encKey, meta);

    // Attempt decryption with wrong revision
    const tamperedMeta: EnvelopeMetadata = {
      ...meta,
      revision: 999, // Tampered revision
    };

    await expect(decryptWithAAD(blob, encKey, tamperedMeta)).rejects.toThrow();
  });

  it('SEC-05: fails decryption if userId in AAD is tampered', async () => {
    const { encKey } = await deriveAccountKeys(passphrase, email);
    const plaintext = JSON.stringify({ tasks: [] });
    const blob = await encryptWithAAD(plaintext, encKey, meta);

    // Attempt decryption with different user
    const tamperedMeta: EnvelopeMetadata = {
      ...meta,
      userId: 'usr_different-user-uuid',
    };

    await expect(decryptWithAAD(blob, encKey, tamperedMeta)).rejects.toThrow();
  });

  it('computes correct 64-character SHA-256 checksums', async () => {
    const payload = 'TaskAir task synchronization payload';
    const sum = await checksum(payload);

    expect(sum).toMatch(/^[a-f0-9]{64}$/);
    expect(sum.length).toBe(64);
  });

  it('SEC-01: gracefully flags or rejects legacy v1 payloads during decrypt', async () => {
    const { encKey } = await deriveAccountKeys(passphrase, email);
    const legacyBlob = {
      version: '1' as const,
      salt: Buffer.alloc(16).toString('base64'),
      iv: Buffer.alloc(12).toString('base64'),
      ciphertext: Buffer.from('unauthenticated payload').toString('base64'),
      authTag: '',
    };

    // decryptWithAAD rejects v1 blobs as insecure
    await expect(decryptWithAAD(legacyBlob, encKey, meta)).rejects.toThrow();
  });
});
