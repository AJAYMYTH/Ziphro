import { describe, it, expect, beforeAll } from 'vitest';

beforeAll(() => {
  process.env.PUBLIC_SUPABASE_URL = process.env.PUBLIC_SUPABASE_URL || 'https://mock-project.supabase.co';
  process.env.PUBLIC_SUPABASE_ANON_KEY = process.env.PUBLIC_SUPABASE_ANON_KEY || 'mock-anon-key';
});

import { GET as healthHandler } from '../src/pages/api/health';
import { z } from 'zod';

const EncryptedBlobSchema = z.object({
  version: z.enum(['1', '2']),
  iterations: z.number().int().min(100_000).max(2_000_000).optional(),
  salt: z.string().max(64),
  iv: z.string().length(16),
  ciphertext: z.string().max(5_242_880),
  authTag: z.string().length(24),
  revision: z.number().int().nonnegative().optional(),
});

const UploadPayloadSchema = z
  .object({
    device_id: z.string().optional(),
    deviceId: z.string().optional(),

    checksum: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
    payloadHash: z.string().regex(/^[a-f0-9]{64}$/i).optional(),

    expected_checksum: z.string().optional(),
    expectedPayloadHash: z.string().optional(),

    expected_revision: z.number().int().nonnegative().optional(),
    expectedRevision: z.number().int().nonnegative().optional(),

    encrypted_blob: EncryptedBlobSchema.optional(),
    encryptedPayload: EncryptedBlobSchema.optional(),
  })
  .refine(
    (data) => (data.checksum || data.payloadHash) && (data.encrypted_blob || data.encryptedPayload),
    {
      message: 'Must provide payloadHash (or checksum) and encryptedPayload (or encrypted_blob)',
    }
  );

const McpEventSchema = z
  .object({
    deviceId: z.string().optional(),
    agentName: z.string().optional(),
    agent_name: z.string().optional(),
    toolName: z.string().optional(),
    tool_name: z.string().optional(),
    status: z.enum(['success', 'error']),
    durationMs: z.number().int().nonnegative().optional(),
    duration_ms: z.number().int().nonnegative().optional(),
    revisionAfter: z.number().int().nonnegative().optional(),
  })
  .refine((data) => data.toolName || data.tool_name, {
    message: 'toolName is required',
  });

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

describe('v2 Zero-Knowledge API Contract & Handlers', () => {
  it('GET /api/health returns 200 with v2 zero-knowledge runtime status', async () => {
    const request = new Request('http://localhost:4321/api/health', {
      headers: { Origin: 'http://localhost:4321' },
    });
    // @ts-ignore
    const response = await healthHandler({ request });
    expect(response.status).toBe(200);

    const data = await response.json();
    expect(data.status).toBe('ok');
    expect(data.version).toBe('v2');
    expect(data.cryptoContract).toBe('v2-zero-knowledge');
    expect(data.kdf).toBe('PBKDF2-HMAC-SHA256(600k) + HKDF-SHA256');
    expect(data.cipher).toBe('AES-256-GCM');
    expect(data.services.postgres).toBe('healthy');
  });

  it('validates v2 camelCase sync upload payload', () => {
    const rawCiphertext = Buffer.from('v2 zero-knowledge encrypted tasks').toString('base64');
    const validV2Payload = {
      deviceId: 'c39a4b10-91e2-4c60-8114-56789abcdef0',
      expectedRevision: 14,
      payloadHash: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
      encryptedPayload: {
        version: '2' as const,
        iterations: 600000,
        salt: Buffer.alloc(16).toString('base64'),
        iv: Buffer.alloc(12).toString('base64'),
        ciphertext: rawCiphertext,
        authTag: Buffer.alloc(16).toString('base64'),
      },
    };

    const parsed = UploadPayloadSchema.safeParse(validV2Payload);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.deviceId).toBe('c39a4b10-91e2-4c60-8114-56789abcdef0');
      expect(parsed.data.expectedRevision).toBe(14);
      expect(parsed.data.payloadHash).toBe(
        '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'
      );
    }
  });

  it('rejects upload payload missing both payloadHash and checksum', () => {
    const invalidPayload = {
      deviceId: 'c39a4b10-91e2-4c60-8114-56789abcdef0',
      encryptedPayload: {
        version: '2',
        iterations: 600000,
        salt: Buffer.alloc(16).toString('base64'),
        iv: Buffer.alloc(12).toString('base64'),
        ciphertext: 'YWJjZA==',
        authTag: Buffer.alloc(16).toString('base64'),
      },
    };

    const parsed = UploadPayloadSchema.safeParse(invalidPayload);
    expect(parsed.success).toBe(false);
  });

  it('constantTimeEqual correctly compares digests without timing leaks', () => {
    const hashA = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
    const hashB = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
    const hashC = '7c4a8d09ca3762af61e59520943dc26494f8941b000000000000000000000000';

    expect(constantTimeEqual(hashA, hashB)).toBe(true);
    expect(constantTimeEqual(hashA, hashC)).toBe(false);
    expect(constantTimeEqual(hashA, 'short')).toBe(false);
  });

  it('validates MCP events schema for audit telemetry', () => {
    const validMcpEvent = {
      deviceId: 'c39a4b10-91e2-4c60-8114-56789abcdef0',
      toolName: 'complete_task',
      status: 'success' as const,
      durationMs: 184,
      revisionAfter: 15,
    };

    const parsed = McpEventSchema.safeParse(validMcpEvent);
    expect(parsed.success).toBe(true);

    const invalidStatus = {
      toolName: 'complete_task',
      status: 'unknown',
    };
    expect(McpEventSchema.safeParse(invalidStatus).success).toBe(false);

    const missingTool = {
      status: 'success',
      durationMs: 50,
    };
    expect(McpEventSchema.safeParse(missingTool).success).toBe(false);
  });

  it('exports complete CRUD handlers for /api/v1/tasks', async () => {
    const tasksRoute = await import('../src/pages/api/v1/tasks');
    expect(typeof tasksRoute.GET).toBe('function');
    expect(typeof tasksRoute.POST).toBe('function');
    expect(typeof tasksRoute.PUT).toBe('function');
    expect(typeof tasksRoute.PATCH).toBe('function');
    expect(typeof tasksRoute.DELETE).toBe('function');
    expect(typeof tasksRoute.OPTIONS).toBe('function');

    // Test OPTIONS preflight
    const optReq = new Request('http://localhost:4321/api/v1/tasks', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:4321' },
    });
    // @ts-ignore
    const optRes = await tasksRoute.OPTIONS({ request: optReq });
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get('Access-Control-Allow-Methods')).toContain('GET');
    expect(optRes.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(optRes.headers.get('Access-Control-Allow-Methods')).toContain('PUT');
    expect(optRes.headers.get('Access-Control-Allow-Methods')).toContain('PATCH');
    expect(optRes.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
  });

  it('rejects unauthenticated requests to /api/v1/tasks', async () => {
    const tasksRoute = await import('../src/pages/api/v1/tasks');
    const getReq = new Request('http://localhost:4321/api/v1/tasks', {
      method: 'GET',
    });
    // @ts-ignore
    const getRes = await tasksRoute.GET({ request: getReq });
    expect(getRes.status).toBe(401);

    const delReq = new Request('http://localhost:4321/api/v1/tasks', {
      method: 'DELETE',
    });
    // @ts-ignore
    const delRes = await tasksRoute.DELETE({ request: delReq });
    expect(delRes.status).toBe(401);
  });

  it('selects service-role database client for zp_live_ and tok_ device tokens (not PostgREST JWT forwarding)', async () => {
    const { getDatabaseClient } = await import('../src/lib/supabase');
    const prevServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    try {
      expect(() => getDatabaseClient('Bearer zp_live_0123456789abcdef')).toThrow(
        'SUPABASE_SERVICE_ROLE_KEY is required'
      );
      expect(() => getDatabaseClient('Bearer tok_0123456789abcdef')).toThrow(
        'SUPABASE_SERVICE_ROLE_KEY is required'
      );
      // JWT (3-part) uses the user-scoped anon client with Authorization forwarding
      expect(() => getDatabaseClient('Bearer header.payload.signature')).not.toThrow();
    } finally {
      if (prevServiceKey !== undefined) {
        process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
      }
    }
  });
});
