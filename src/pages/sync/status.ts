import type { APIRoute } from 'astro';
import { getDatabaseClient } from '../../lib/supabase';
import { authenticateRequest } from '../../lib/auth';
import { checkRateLimit, extractTrustedIp } from '../../lib/rateLimit';
import { fetchUserSyncLog, resolveSyncRevision } from '../../lib/syncLogs';

const ALLOWED_ORIGINS = [
  'https://ziphro.vercel.app',
  'https://api-ziphro.vercel.app',
  'http://localhost:4321',
  'http://localhost:3000',
];

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key, X-Device-Id, X-Request-Id',
    'Vary': 'Origin',
  };

  // SEC-07: Strict CORS check
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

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
          error: { code: 'UNAUTHENTICATED', message: 'Unauthorized', requestId },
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
      'file_id',
      'checksum',
      'revision',
      'updated_at',
      'encrypted_blob',
    ]);

    if (error) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'STORAGE_PROVIDER_ERROR', message: error.message, requestId },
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
          success: true,
          data: {
            hasRemoteBlob: false,
            revision: 0,
            cryptoVersion: '2',
            payloadHash: null,
            checksum: null,
            lastUpdatedByDeviceId: null,
            device_id: null,
            updatedAt: null,
            updated_at: null,
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const revision = resolveSyncRevision(data, 1);
    const checksum = data.checksum || '';
    const updatedAt = data.updated_at || new Date().toISOString();
    const deviceId = data.device_id || 'web';
    const cryptoVersion = data.encrypted_blob?.version || '2';

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          hasRemoteBlob: true,
          revision,
          cryptoVersion,
          payloadHash: checksum,
          checksum,
          lastUpdatedByDeviceId: deviceId,
          deviceId,
          device_id: deviceId,
          updatedAt,
          updated_at: updatedAt,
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
        error: { code: 'INTERNAL', message: err instanceof Error ? err.message : 'Unknown error', requestId },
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
