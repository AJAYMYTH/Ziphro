import type { APIRoute } from 'astro';
import { z } from 'zod';
import { extractBearerToken, getSupabaseClient } from '../../lib/supabase';
import { checkRateLimit, extractTrustedIp } from '../../lib/rateLimit';
import { sanitizeDisplayLabel } from '../../lib/security';

const ALLOWED_PLATFORMS = new Set(['cli', 'mcp', 'web', 'desktop', 'mobile']);

const DevicePostSchema = z.object({
  deviceName: z.string().max(120).optional(),
  device_name: z.string().max(120).optional(),
  clientType: z.string().max(32).optional(),
  platform: z.string().max(32).optional(),
  deviceId: z.string().regex(/^[a-zA-Z0-9_-]{4,100}$/).optional(),
  id: z.string().regex(/^[a-zA-Z0-9_-]{4,100}$/).optional(),
}).passthrough();

// Memory cache for idempotent requests within 24h
const idempotencyCache = new Map<string, { body: any; status: number; timestamp: number }>();

function generateSyncToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return 'zp_live_' + Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Resolves the authenticated Supabase user and returns a Supabase client bound
 * to that user's Bearer JWT so RLS-protected writes on `public.devices` succeed.
 */
async function authenticateDeviceCaller(
  authHeader: string,
  body: Record<string, any>,
  requestId: string
): Promise<{
  user?: any;
  supabase?: ReturnType<typeof getSupabaseClient>;
  errorResponse?: Response;
}> {
  // 1. Try auth via Bearer header
  const bearerToken = extractBearerToken(authHeader);
  if (bearerToken) {
    const bearerClient = getSupabaseClient(authHeader);
    const { data, error } = await bearerClient.auth.getUser();
    if (!error && data?.user) {
      return { user: data.user, supabase: bearerClient };
    }
  }

  // 2. Or auth via email + authKey / password in body (Section 4.3)
  if (body.email && (body.authKey || body.password)) {
    const secret = body.authKey || body.password;
    const normalizedEmail = String(body.email).trim().toLowerCase();
    const signInClient = getSupabaseClient();
    const { data, error } = await signInClient.auth.signInWithPassword({
      email: normalizedEmail,
      password: secret,
    });

    if (error || !data?.user) {
      return {
        errorResponse: new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'INVALID_AUTH_KEY',
              message: 'Invalid credentials or authentication key verifier mismatch.',
              requestId,
            },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
        ),
      };
    }

    const sessionToken = data.session?.access_token;
    const authedClient = sessionToken
      ? getSupabaseClient(`Bearer ${sessionToken}`)
      : signInClient;

    return { user: data.user, supabase: authedClient };
  }

  return {
    errorResponse: new Response(
      JSON.stringify({
        success: false,
        error: { code: 'UNAUTHENTICATED', message: 'Unauthorized. Valid credentials or token required.', requestId },
      }),
      { status: 401, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
    ),
  };
}

export const POST: APIRoute = async ({ request }) => {
  const requestId = request.headers.get('x-request-id') || `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const idempotencyKey = request.headers.get('idempotency-key');

  // Check idempotency cache
  if (idempotencyKey && idempotencyCache.has(idempotencyKey)) {
    const cached = idempotencyCache.get(idempotencyKey)!;
    if (Date.now() - cached.timestamp < 1000 * 60 * 60 * 24) {
      return new Response(JSON.stringify(cached.body), {
        status: cached.status,
        headers: {
          'Content-Type': 'application/json',
          'X-Request-Id': requestId,
          'X-Idempotent-Replay': 'true',
        },
      });
    }
  }

  try {
    const clientIp = extractTrustedIp(request);
    const withinLimit = await checkRateLimit(`ip:${clientIp}`, 'auth');
    if (!withinLimit) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests, try again shortly.', requestId },
        }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '60', 'X-Request-Id': requestId },
        }
      );
    }

    let body: any = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const parsedInput = DevicePostSchema.safeParse(body);
    if (!parsedInput.success) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'VALIDATION_FAILED', message: 'Invalid device payload', requestId },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const authHeader = request.headers.get('Authorization') || '';
    const { user, supabase, errorResponse } = await authenticateDeviceCaller(authHeader, body, requestId);
    if (errorResponse || !user || !supabase) {
      return errorResponse!;
    }

    const rawName = parsedInput.data.deviceName || parsedInput.data.device_name || 'CLI/MCP Client';
    const deviceName = sanitizeDisplayLabel(rawName, 80) || 'CLI/MCP Client';
    const explicitPlatform = parsedInput.data.clientType ?? parsedInput.data.platform;
    let clientType = 'cli';
    if (explicitPlatform !== undefined) {
      const normalized = explicitPlatform.trim().toLowerCase();
      if (!ALLOWED_PLATFORMS.has(normalized)) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'VALIDATION_FAILED',
              message: 'Invalid device platform. Allowed: cli, mcp, web, desktop, mobile.',
              requestId,
            },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
        );
      }
      clientType = normalized;
    }
    const deviceId = parsedInput.data.deviceId || parsedInput.data.id || crypto.randomUUID();

    const syncToken = generateSyncToken();
    const syncTokenHash = await hashToken(syncToken);
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 90).toISOString(); // 90 days

    const { error: dbError } = await supabase.from('devices').upsert({
      id: deviceId,
      user_id: user.id,
      device_name: deviceName,
      platform: clientType,
      sync_token_hash: syncTokenHash,
      expires_at: expiresAt,
      created_at: new Date().toISOString(),
    });

    if (dbError) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'STORAGE_PROVIDER_ERROR', message: dbError.message, requestId },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const normalizedEmail = (user.email || '').trim().toLowerCase();
    const responseBody = {
      success: true,
      data: {
        id: deviceId,
        deviceId: deviceId,
        syncToken,
        sync_token: syncToken,
        expiresAt,
        expires_at: expiresAt,
        kdfParams: {
          algorithm: 'pbkdf2-sha256+hkdf-sha256',
          iterations: 600000,
          salt: Buffer.from(normalizedEmail).toString('base64'),
        },
      },
    };

    if (idempotencyKey) {
      idempotencyCache.set(idempotencyKey, { body: responseBody, status: 201, timestamp: Date.now() });
    }

    return new Response(JSON.stringify(responseBody), {
      status: 201,
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: { code: 'INTERNAL', message: err instanceof Error ? err.message : 'Unknown error', requestId },
      }),
      { status: 500, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
    );
  }
};

export const GET: APIRoute = async ({ request }) => {
  const requestId = request.headers.get('x-request-id') || `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  try {
    const authHeader = request.headers.get('Authorization') || '';
    const supabase = getSupabaseClient(authHeader);
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'UNAUTHENTICATED', message: userError?.message || 'Unauthorized', requestId },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const url = new URL(request.url);
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '20', 10), 50);

    const { data, error } = await supabase
      .from('devices')
      .select('id, device_name, platform, created_at, expires_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'STORAGE_PROVIDER_ERROR', message: error.message, requestId },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const formattedDevices = (data || []).map((d) => ({
      id: d.id,
      deviceId: d.id,
      deviceName: d.device_name,
      platform: d.platform,
      createdAt: d.created_at,
      expiresAt: d.expires_at,
    }));

    return new Response(
      JSON.stringify({
        success: true,
        data: formattedDevices,
        meta: {
          total: formattedDevices.length,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: { code: 'INTERNAL', message: err instanceof Error ? err.message : 'Unknown error', requestId },
      }),
      { status: 500, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
    );
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  const requestId = request.headers.get('x-request-id') || `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  try {
    const authHeader = request.headers.get('Authorization') || '';
    const supabase = getSupabaseClient(authHeader);
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Unauthorized', requestId },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const url = new URL(request.url);
    const revokeAll = url.searchParams.get('all') === 'true';
    const deviceId = url.searchParams.get('id') || url.searchParams.get('deviceId');

    if (revokeAll) {
      const { error: delAllError } = await supabase
        .from('devices')
        .delete()
        .eq('user_id', user.id);

      if (delAllError) {
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'STORAGE_PROVIDER_ERROR', message: delAllError.message, requestId },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          data: { revokedAll: true },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    if (!deviceId || !/^[a-zA-Z0-9_-]{4,128}$/.test(deviceId)) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'BAD_REQUEST', message: 'Invalid or missing deviceId parameter', requestId },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const { error: delError } = await supabase
      .from('devices')
      .delete()
      .eq('id', deviceId)
      .eq('user_id', user.id);

    if (delError) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'STORAGE_PROVIDER_ERROR', message: delError.message, requestId },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: { id: deviceId, revoked: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: { code: 'INTERNAL', message: err instanceof Error ? err.message : 'Unknown error', requestId },
      }),
      { status: 500, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
    );
  }
};
