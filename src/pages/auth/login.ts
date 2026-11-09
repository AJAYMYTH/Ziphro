import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getSupabaseClient } from '../../lib/supabase';
import { checkRateLimit, extractTrustedIp } from '../../lib/rateLimit';

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).optional(),
  authKey: z.string().min(1).optional(),
}).refine((data) => data.authKey || data.password, {
  message: 'Either authKey or password is required',
});

export const POST: APIRoute = async ({ request }) => {
  const requestId = request.headers.get('x-request-id') || `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  try {
    const clientIp = extractTrustedIp(request);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'BAD_REQUEST', message: 'Invalid JSON body', requestId },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const parseResult = LoginSchema.safeParse(body);
    if (!parseResult.success) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'VALIDATION_FAILED', message: 'Invalid email or password format', requestId },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const { email, password, authKey } = parseResult.data;
    const secretKey = (authKey || password) as string;
    const normalizedEmail = email.trim().toLowerCase();

    console.log(`[AUTH:LOGIN] Sign-in attempt for ${normalizedEmail} from IP ${clientIp} [req: ${requestId}]`);

    // SEC-03: Rate-limit BOTH the IP and normalized account identifier
    const ipAllowed = await checkRateLimit(`ip:${clientIp}`, 'auth');
    const accountAllowed = await checkRateLimit(`acct:${normalizedEmail}`, 'auth');

    if (!ipAllowed || !accountAllowed) {
      console.warn(`[AUTH:LOGIN] Blocked by rate limiter: ipAllowed=${ipAllowed}, accountAllowed=${accountAllowed} (${normalizedEmail})`);
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many authentication attempts. Please try again shortly.',
            requestId,
          },
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '60',
            'X-Request-Id': requestId,
          },
        }
      );
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: secretKey,
    });

    if (error) {
      console.warn(`[AUTH:LOGIN] Auth failure for ${normalizedEmail}: ${error.message} [status: ${error.status || 401}]`);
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

    console.log(`[AUTH:LOGIN] Success for ${normalizedEmail} (user: ${data.user?.id})`);
    const expiresIn = data.session?.expires_in || 3600;

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          accessToken: data.session?.access_token,
          access_token: data.session?.access_token,
          refreshToken: data.session?.refresh_token,
          refresh_token: data.session?.refresh_token,
          expiresIn,
          expires_at: Math.floor(Date.now() / 1000) + expiresIn,
          user: {
            id: data.user?.id,
            email: data.user?.email || normalizedEmail,
            display_name: data.user?.user_metadata?.display_name || '',
          },
          kdfParams: {
            algorithm: 'pbkdf2-sha256+hkdf-sha256',
            iterations: 600000,
            salt: Buffer.from(normalizedEmail).toString('base64'),
          },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code: 'INTERNAL',
          message: err instanceof Error ? err.message : 'Unknown error',
          requestId,
        },
      }),
      { status: 500, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
    );
  }
};
