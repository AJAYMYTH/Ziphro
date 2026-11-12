import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getDatabaseClient } from '../../lib/supabase';
import { authenticateRequest } from '../../lib/auth';
import { DriveService } from '../../lib/drive';
import { checkRateLimit, extractTrustedIp } from '../../lib/rateLimit';
import { fetchUserSyncLog, resolveSyncRevision, upsertUserSyncLog } from '../../lib/syncLogs';

const ALLOWED_ORIGINS = [
  'https://api-ziphro.vercel.app',
  'https://ziphro.dev',
  'https://ziphro.vercel.app',
  'http://localhost:4321',
  'http://localhost:3000',
];

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key, X-Idempotency-Key, X-Request-Id',
    'Vary': 'Origin',
  };

  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

// SEC-07 & SEC-05: Runtime schema validation with size & revision bounds
const EncryptedBlobSchema = z.object({
  version: z.enum(['1', '2']),
  iterations: z.number().int().min(100_000).max(2_000_000).optional(),
  salt: z.string().max(64),
  iv: z.string().length(16), // 12 bytes Base64-encoded = 16 chars
  ciphertext: z.string().max(5_242_880), // Cap encrypted payload at 5 MB
  authTag: z.string().length(24), // 16 bytes Base64-encoded = 24 chars
  revision: z.number().int().nonnegative().optional(),
});

const UploadPayloadSchema = z
  .object({
    device_id: z.string().optional(),
    deviceId: z.string().optional(),

    checksum: z.string().regex(/^[a-f0-9]{64}$/i, 'Payload checksum must be a 64-char hex SHA-256 string').optional(),
    payloadHash: z.string().regex(/^[a-f0-9]{64}$/i, 'payloadHash must be a 64-char hex SHA-256 string').optional(),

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

interface IdempotentRecord {
  userId: string;
  response: Record<string, unknown>;
  statusCode: number;
  createdAt: number;
}

// In-memory idempotency cache (keyed by Idempotency-Key)
const idempotencyStore = new Map<string, IdempotentRecord>();

function cleanIdempotencyStore() {
  const now = Date.now();
  for (const [key, record] of idempotencyStore.entries()) {
    if (now - record.createdAt > 24 * 60 * 60 * 1000) {
      idempotencyStore.delete(key);
    }
  }
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

async function computeSha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function verifyPayloadHash(ciphertext: string, expectedHash: string): Promise<boolean> {
  const normalizedExpected = expectedHash.trim().toLowerCase();

  // 1. Check SHA256 of raw base64 decoded byte buffer
  try {
    const rawBuffer = Buffer.from(ciphertext, 'base64');
    const hash = await computeSha256Hex(rawBuffer);
    if (constantTimeEqual(hash, normalizedExpected)) {
      return true;
    }
  } catch {
    // ignore
  }

  // 2. Check SHA256 of utf-8 string encoding
  try {
    const utf8Bytes = new TextEncoder().encode(ciphertext);
    const hash = await computeSha256Hex(utf8Bytes);
    if (constantTimeEqual(hash, normalizedExpected)) {
      return true;
    }
  } catch {
    // ignore
  }

  return false;
}

function generateSyncToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return 'tok_' + Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const POST: APIRoute = async ({ request }) => {
  const corsHeaders = getCorsHeaders(request);
  const requestId =
    request.headers.get('x-request-id') ||
    `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  try {
    const clientIp = extractTrustedIp(request);
    const withinLimit = await checkRateLimit(`ip:${clientIp}`, 'sync');
    if (!withinLimit) {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many sync requests, try again shortly.',
            requestId,
          },
        }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const userId = await authenticateRequest(request);
    if (!userId) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Unauthorized', requestId },
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    // Check Idempotency-Key
    cleanIdempotencyStore();
    const idempotencyKey =
      request.headers.get('idempotency-key') ||
      request.headers.get('x-idempotency-key');

    if (idempotencyKey) {
      const cached = idempotencyStore.get(idempotencyKey);
      if (cached && cached.userId === userId) {
        return new Response(JSON.stringify(cached.response), {
          status: cached.statusCode,
          headers: {
            'Content-Type': 'application/json',
            'X-Request-Id': requestId,
            'X-Idempotent-Replay': 'true',
            ...corsHeaders,
          },
        });
      }
    }

    // Parse and validate payload with Zod
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'BAD_REQUEST', message: 'Invalid JSON payload', requestId },
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const parseResult = UploadPayloadSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid payload structure',
            details: parseResult.error.flatten(),
            requestId,
          },
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    // Unify camelCase and snake_case fields
    const encrypted_blob = (parseResult.data.encryptedPayload || parseResult.data.encrypted_blob)!;
    const checksum = (parseResult.data.payloadHash || parseResult.data.checksum)!.toLowerCase();
    const expected_checksum = parseResult.data.expectedPayloadHash || parseResult.data.expected_checksum;
    const expected_revision =
      parseResult.data.expectedRevision !== undefined
        ? parseResult.data.expectedRevision
        : parseResult.data.expected_revision;
    const device_id = parseResult.data.deviceId || parseResult.data.device_id;

    // Cryptographic integrity check: Verify SHA256(ciphertext) matches payloadHash
    if (parseResult.data.payloadHash) {
      const isHashValid = await verifyPayloadHash(encrypted_blob.ciphertext, checksum);
      if (!isHashValid) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'HASH_MISMATCH',
              message: 'Calculated SHA-256 payload hash does not match payloadHash.',
              requestId,
            },
          }),
          {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
          }
        );
      }
    }

    const databaseClient = getDatabaseClient(request.headers.get('Authorization') || '');

    // Check for concurrency conflict & monotonic revision rollback protection (SEC-05)
    const { data: current } = await fetchUserSyncLog(databaseClient, userId, [
      'checksum',
      'revision',
      'encrypted_blob',
    ]);

    const currentRev = current ? resolveSyncRevision(current, 1) : 0;

    if (current) {
      if (expected_checksum && current.checksum !== expected_checksum) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'CONFLICT',
              message: 'Task list was modified by another device.',
              details: {
                serverRevision: currentRev,
                serverPayloadHash: current.checksum,
              },
              requestId,
            },
          }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
          }
        );
      }

      // Check revision match or monotonic rollback protection
      if (expected_revision !== undefined && expected_revision !== currentRev) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'REVISION_CONFLICT',
              message: `Vault is at revision ${currentRev}; expected ${expected_revision}. Download remote blob and merge vector clocks.`,
              details: {
                serverRevision: currentRev,
                serverPayloadHash: current.checksum,
              },
              requestId,
            },
          }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
          }
        );
      }
    }

    const nextRevision = currentRev + 1;

    // Resolve or create device record to satisfy foreign key constraint
    let finalDeviceId = device_id;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let deviceExists = false;

    if (finalDeviceId && uuidRegex.test(finalDeviceId)) {
      const { data: devCheck } = await databaseClient
        .from('devices')
        .select('id')
        .eq('id', finalDeviceId)
        .eq('user_id', userId)
        .maybeSingle();
      if (devCheck) {
        deviceExists = true;
      }
    }

    if (!deviceExists) {
      const authHeader = request.headers.get('Authorization') || '';
      const token = authHeader.replace('Bearer ', '');
      const tokenHash = await hashToken(token);

      const { data: dev } = await databaseClient
        .from('devices')
        .select('id')
        .eq('sync_token_hash', tokenHash)
        .eq('user_id', userId)
        .maybeSingle();

      if (dev) {
        finalDeviceId = dev.id;
      } else {
        const { data: firstDev } = await databaseClient
          .from('devices')
          .select('id')
          .eq('user_id', userId)
          .limit(1);

        if (firstDev && firstDev.length > 0) {
          finalDeviceId = firstDev[0].id;
        } else {
          const fallbackToken = generateSyncToken();
          const fallbackTokenHash = await hashToken(fallbackToken);
          const { data: newDev, error: devError } = await databaseClient
            .from('devices')
            .insert({
              user_id: userId,
              device_name: 'System Client',
              platform: 'web',
              sync_token_hash: fallbackTokenHash,
              expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24 * 90).toISOString(),
            })
            .select('id')
            .single();

          if (newDev) {
            finalDeviceId = newDev.id;
          } else {
            throw new Error(`Device verification failed: ${devError?.message || 'unknown'}`);
          }
        }
      }
    }

    // Trigger backup via pluggable StorageProvider
    const driveService = new DriveService();
    const gdriveFileId = await driveService.uploadTaskBundle(
      userId,
      encrypted_blob,
      checksum,
      nextRevision
    );

    // Upsert the sync log with the monotonic revision
    const now = new Date().toISOString();
    const { data, error } = await upsertUserSyncLog(
      databaseClient,
      {
        user_id: userId,
        device_id: finalDeviceId,
        file_id: gdriveFileId,
        checksum,
        encrypted_blob: { ...(encrypted_blob as Record<string, any>), revision: nextRevision },
        revision: nextRevision,
        updated_at: now,
      },
      { selectSingle: true }
    );

    if (error) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'DB_ERROR', message: error.message, requestId },
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const responsePayload = {
      success: true,
      data: {
        revision: resolveSyncRevision(data, nextRevision),
        payloadHash: checksum,
        updatedAt: data?.updated_at || now,
        user_id: userId,
        device_id: finalDeviceId,
        file_id: gdriveFileId,
        checksum,
      },
    };

    if (idempotencyKey) {
      idempotencyStore.set(idempotencyKey, {
        userId,
        response: responsePayload,
        statusCode: 200,
        createdAt: Date.now(),
      });
    }

    return new Response(JSON.stringify(responsePayload), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code: 'SERVER_ERROR',
          message: err instanceof Error ? err.message : 'Unknown error',
          requestId,
        },
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
      }
    );
  }
};

export const OPTIONS: APIRoute = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
};
