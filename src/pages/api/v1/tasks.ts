import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getDatabaseClient } from '../../../lib/supabase';
import { authenticateRequest } from '../../../lib/auth';
import { DriveService } from '../../../lib/drive';
import { checkRateLimit, extractTrustedIp } from '../../../lib/rateLimit';
import { fetchUserSyncLog, resolveSyncDeviceId, resolveSyncRevision, upsertUserSyncLog } from '../../../lib/syncLogs';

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
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key, X-Idempotency-Key, X-Request-Id, X-Device-Id',
    'Vary': 'Origin',
  };

  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  } else if (!origin) {
    headers['Access-Control-Allow-Origin'] = '*';
  }

  return headers;
}

// ─── Validation Schemas ───────────────────────────────────────────────────────

const EncryptedBlobSchema = z.object({
  version: z.enum(['1', '2']),
  iterations: z.number().int().min(100_000).max(2_000_000).optional(),
  salt: z.string().max(64),
  iv: z.string().length(16), // 12 bytes Base64 = 16 chars
  ciphertext: z.string().max(5_242_880), // Cap payload at 5 MB
  authTag: z.string().length(24), // 16 bytes Base64 = 24 chars
  revision: z.number().int().nonnegative().optional(),
});

const TaskSyncPayloadSchema = z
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

// ─── Idempotency Storage ──────────────────────────────────────────────────────

interface IdempotentRecord {
  userId: string;
  response: Record<string, unknown>;
  statusCode: number;
  createdAt: number;
}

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

  // 1. Raw base64 buffer hash
  try {
    const rawBuffer = Buffer.from(ciphertext, 'base64');
    const hash = await computeSha256Hex(rawBuffer);
    if (constantTimeEqual(hash, normalizedExpected)) return true;
  } catch {
    // continue
  }

  // 2. UTF-8 string encoding hash
  try {
    const utf8Bytes = new TextEncoder().encode(ciphertext);
    const hash = await computeSha256Hex(utf8Bytes);
    if (constantTimeEqual(hash, normalizedExpected)) return true;
  } catch {
    // continue
  }

  return false;
}

// ─── GET /api/v1/tasks (Read / Pull Tasks) ────────────────────────────────────

export const GET: APIRoute = async ({ request }) => {
  const requestId = request.headers.get('x-request-id') || `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const corsHeaders = getCorsHeaders(request);

  try {
    const clientIp = extractTrustedIp(request);
    const withinLimit = await checkRateLimit(`ip:${clientIp}`, 'sync');
    if (!withinLimit) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests, try again shortly.', requestId },
        }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '60', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const userId = await authenticateRequest(request);
    if (!userId) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Unauthorized. Bearer token or sync key required.', requestId },
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const databaseClient = getDatabaseClient(request.headers.get('Authorization') || '');
    const { data, error } = await fetchUserSyncLog(databaseClient, userId, [
      'user_id',
      'device_id',
      'encrypted_blob',
      'checksum',
      'revision',
      'updated_at',
    ]);

    if (error) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'STORAGE_ERROR', message: error.message, requestId },
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    if (!data) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'NOT_FOUND', message: 'No tasks found for user vault.', requestId },
        }),
        {
          status: 404,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const revision = resolveSyncRevision(data, 1);
    const checksum = data.checksum || '';
    const deviceId = data.device_id || 'web';
    const updatedAt = data.updated_at || new Date().toISOString();
    const encryptedBlob = data.encrypted_blob;

    // Optional: client revision check for 304 / unmodified polling
    const url = new URL(request.url);
    const clientRevision = url.searchParams.get('revision');
    if (clientRevision && parseInt(clientRevision, 10) === revision) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            unmodified: true,
            revision,
            checksum,
            updatedAt,
            updated_at: updatedAt,
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          userId,
          user_id: userId,
          revision,
          deviceId,
          device_id: deviceId,
          payloadHash: checksum,
          checksum,
          updatedAt,
          updated_at: updatedAt,
          encryptedPayload: encryptedBlob,
          encrypted_blob: encryptedBlob,
        },
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error', requestId },
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
      }
    );
  }
};

// ─── Core Task Sync Handler (POST & PUT) ──────────────────────────────────────

async function handleTaskSync(request: Request, isPutMethod: boolean): Promise<Response> {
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
          error: { code: 'UNAUTHENTICATED', message: 'Unauthorized. Bearer token or sync key required.', requestId },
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

    // Parse and validate payload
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

    const parseResult = TaskSyncPayloadSchema.safeParse(rawBody);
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

    const encrypted_blob = (parseResult.data.encryptedPayload || parseResult.data.encrypted_blob)!;
    const checksum = (parseResult.data.payloadHash || parseResult.data.checksum)!.toLowerCase();
    const expected_checksum = parseResult.data.expectedPayloadHash || parseResult.data.expected_checksum;
    const expected_revision = parseResult.data.expectedRevision ?? parseResult.data.expected_revision;
    const device_id = parseResult.data.deviceId || parseResult.data.device_id || 'api';

    // Verify cryptographic ciphertext hash integrity
    const isValidHash = await verifyPayloadHash(encrypted_blob.ciphertext, checksum);
    if (!isValidHash) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'HASH_MISMATCH', message: 'Checksum does not match payload ciphertext', requestId },
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const databaseClient = getDatabaseClient(request.headers.get('Authorization') || '');

    // Fetch existing vault sync state
    const { data: existing, error: fetchError } = await fetchUserSyncLog(databaseClient, userId, [
      'revision',
      'checksum',
      'encrypted_blob',
    ]);

    if (fetchError && fetchError.code !== 'PGRST116') {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'DATABASE_ERROR', message: fetchError.message, requestId },
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const currentRevision = existing ? resolveSyncRevision(existing, 1) : 0;
    const currentChecksum = existing?.checksum || null;

    // Optimistic Concurrency Control (CAS)
    if (existing) {
      if (expected_revision !== undefined && expected_revision !== currentRevision) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'REVISION_CONFLICT',
              message: `Revision conflict. Expected revision ${expected_revision}, but current vault is at revision ${currentRevision}.`,
              current_revision: currentRevision,
              current_checksum: currentChecksum,
              encrypted_blob: existing.encrypted_blob,
              requestId,
            },
          }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
          }
        );
      }

      if (expected_checksum && currentChecksum && expected_checksum !== currentChecksum) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'CHECKSUM_CONFLICT',
              message: 'Checksum conflict. Cloud state has been updated by another client.',
              current_revision: currentRevision,
              current_checksum: currentChecksum,
              encrypted_blob: existing.encrypted_blob,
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

    // Determine next monotonic revision
    const proposedRevision = encrypted_blob.revision ?? (currentRevision + 1);
    const nextRevision = Math.max(proposedRevision, currentRevision + 1);

    // Resolve valid devices.id UUID to satisfy sync_logs foreign-key constraint
    const resolvedDeviceId = await resolveSyncDeviceId(
      databaseClient,
      userId,
      device_id,
      request.headers.get('Authorization') || ''
    );

    // Trigger backup via pluggable StorageProvider (fallback string when local DB storage is used)
    let backupFileId = `supabase_sync_log_${userId}`;
    try {
      const driveService = new DriveService();
      backupFileId = await driveService.uploadTaskBundle(
        userId,
        encrypted_blob as any,
        checksum,
        nextRevision
      );
    } catch (err) {
      console.error('[DriveBackup] Fallback after backup error:', err);
    }

    const now = new Date().toISOString();
    const { error: upsertError } = await upsertUserSyncLog(databaseClient, {
      user_id: userId,
      device_id: resolvedDeviceId,
      file_id: backupFileId,
      encrypted_blob: { ...encrypted_blob, revision: nextRevision },
      checksum,
      revision: nextRevision,
      updated_at: now,
    });

    if (upsertError) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'DATABASE_ERROR', message: upsertError.message, requestId },
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const responseBody = {
      success: true,
      data: {
        revision: nextRevision,
        payloadHash: checksum,
        checksum,
        updatedAt: now,
        updated_at: now,
        deviceId: resolvedDeviceId,
        device_id: resolvedDeviceId,
        userId,
      },
    };

    const statusCode = isPutMethod || existing ? 200 : 201;

    // Cache idempotency record
    if (idempotencyKey) {
      idempotencyStore.set(idempotencyKey, {
        userId,
        response: responseBody,
        statusCode,
        createdAt: Date.now(),
      });
    }

    return new Response(JSON.stringify(responseBody), {
      status: statusCode,
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error', requestId },
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
      }
    );
  }
}

// ─── POST /api/v1/tasks (Create / Push Tasks) ─────────────────────────────────

export const POST: APIRoute = async ({ request }) => {
  return handleTaskSync(request, false);
};

// ─── PUT /api/v1/tasks (Update / CAS Commit Tasks) ─────────────────────────────

export const PUT: APIRoute = async ({ request }) => {
  return handleTaskSync(request, true);
};

// ─── PATCH /api/v1/tasks (Partial Mutate / Status Transition) ──────────────────

export const PATCH: APIRoute = async ({ request }) => {
  return handleTaskSync(request, true);
};

// ─── DELETE /api/v1/tasks (Reset / Clear Tasks) ───────────────────────────────

export const DELETE: APIRoute = async ({ request }) => {
  const requestId = request.headers.get('x-request-id') || `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const corsHeaders = getCorsHeaders(request);

  try {
    const clientIp = extractTrustedIp(request);
    const withinLimit = await checkRateLimit(`ip:${clientIp}`, 'sync');
    if (!withinLimit) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests, try again shortly.', requestId },
        }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '60', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const userId = await authenticateRequest(request);
    if (!userId) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Unauthorized.', requestId },
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const databaseClient = getDatabaseClient(request.headers.get('Authorization') || '');

    // Reset vault sync entry
    const { error } = await databaseClient
      .from('sync_logs')
      .delete()
      .eq('user_id', userId);

    if (error) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'DATABASE_ERROR', message: error.message, requestId },
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          deleted: true,
          reset: true,
          userId,
          timestamp: new Date().toISOString(),
        },
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error', requestId },
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
      }
    );
  }
};

// ─── OPTIONS /api/v1/tasks (CORS Preflight) ───────────────────────────────────

export const OPTIONS: APIRoute = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
};

