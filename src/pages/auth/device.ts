import type { APIRoute } from 'astro';
import { getSupabaseClient } from '../../lib/supabase';
import { checkRateLimit, extractTrustedIp } from '../../lib/rateLimit';

// Memory cache for idempotent requests within 24h
const idempotencyCache = new Map<string, { body: any; status: number; timestamp: number }>();

function generateSyncToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return 'ta_live_' + Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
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

    const authHeader = request.headers.get('Authorization') || '';
    let user: any = null;

    // 1. Try auth via Bearer header
    if (authHeader) {
      const supabase = getSupabaseClient(authHeader);
      const { data, error } = await supabase.auth.getUser();
      if (!error && data?.user) {
        user = data.user;
      }
    }

    // 2. Or auth via email + authKey / password in body (Section 4.3)
    if (!user && body.email && (body.authKey || body.password)) {
      const secret = body.authKey || body.password;
      const normalizedEmail = body.email.trim().toLowerCase();
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: secret,
      });

      if (error || !data?.user) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'INVALID_AUTH_KEY',
              message: 'Invalid credentials or authentication key verifier mismatch.',
              requestId,
            },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
        );
      }
      user = data.user;
    }

    if (!user) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'UNAUTHENTICATED', message: 'Unauthorized. Valid credentials or token required.', requestId },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const deviceName = body.deviceName || body.device_name || 'CLI/MCP Client';
    const clientType = body.clientType || body.platform || 'cli';
    const deviceId = body.deviceId || body.id || crypto.randomUUID();

    const syncToken = generateSyncToken();
    const syncTokenHash = await hashToken(syncToken);
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 90).toISOString(); // 90 days

    const supabaseAdmin = getSupabaseClient();
    const { error: dbError } = await supabaseAdmin.from('devices').upsert({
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
    const deviceId = url.searchParams.get('id') || url.searchParams.get('deviceId');

    if (!deviceId) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'BAD_REQUEST', message: 'Missing deviceId parameter', requestId },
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
