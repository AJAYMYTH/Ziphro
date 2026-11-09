import { describe, it, expect } from 'vitest';
import { z } from 'zod';

const EncryptedBlobSchema = z.object({
  version: z.enum(['1', '2']),
  iterations: z.number().int().min(100_000).max(2_000_000).optional(),
  salt: z.string().max(64),
  iv: z.string().length(16),
  ciphertext: z.string().max(5_242_880), // 5 MB max
  authTag: z.string().length(24),
  revision: z.number().int().nonnegative().optional(),
});

const UploadPayloadSchema = z.object({
  device_id: z.string().optional(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/i, 'Invalid checksum'),
  expected_checksum: z.string().optional(),
  expected_revision: z.number().int().nonnegative().optional(),
  encrypted_blob: EncryptedBlobSchema,
});

describe('Runtime Payload Validation with Zod (SEC-07)', () => {
  const validBlob = {
    version: '2',
    iterations: 600000,
    salt: Buffer.alloc(16).toString('base64'),
    iv: Buffer.alloc(12).toString('base64'), // 16 chars base64
    ciphertext: Buffer.from('encrypted data').toString('base64'),
    authTag: Buffer.alloc(16).toString('base64'), // 24 chars base64
    revision: 2,
  };

  const validPayload = {
    device_id: 'd9b2d63d-a232-4467-9378-028f090d8a5f',
    checksum: '07d5718dfa73dc2df12aa89445885c344588048259b3805d23d8c1c5ceec257c',
    expected_revision: 1,
    encrypted_blob: validBlob,
  };

  it('accepts valid encrypted upload payload', () => {
    const result = UploadPayloadSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it('rejects oversized encrypted ciphertext (> 5 MB)', () => {
    const hugeCiphertext = 'A'.repeat(5_242_881);
    const oversizedPayload = {
      ...validPayload,
      encrypted_blob: {
        ...validBlob,
        ciphertext: hugeCiphertext,
      },
    };

    const result = UploadPayloadSchema.safeParse(oversizedPayload);
    expect(result.success).toBe(false);
  });

  it('rejects malformed SHA-256 checksums', () => {
    const badChecksumPayload = {
      ...validPayload,
      checksum: 'not-a-valid-sha256-checksum',
    };

    const result = UploadPayloadSchema.safeParse(badChecksumPayload);
    expect(result.success).toBe(false);
  });

  it('rejects invalid IV length (must be 12-byte / 16-char Base64)', () => {
    const badIvPayload = {
      ...validPayload,
      encrypted_blob: {
        ...validBlob,
        iv: 'too-short',
      },
    };

    const result = UploadPayloadSchema.safeParse(badIvPayload);
    expect(result.success).toBe(false);
  });

  it('rejects invalid authTag length (must be 16-byte / 24-char Base64)', () => {
    const badTagPayload = {
      ...validPayload,
      encrypted_blob: {
        ...validBlob,
        authTag: 'short-tag',
      },
    };

    const result = UploadPayloadSchema.safeParse(badTagPayload);
    expect(result.success).toBe(false);
  });
});
