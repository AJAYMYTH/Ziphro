import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getSupabaseClient, getDatabaseClient } from '../../lib/supabase';
import { checkRateLimit, extractTrustedIp } from '../../lib/rateLimit';
import { upsertUserSyncLog } from '../../lib/syncLogs';

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password secret must be at least 8 characters').optional(),
  authKey: z.string().min(8, 'authKey must be at least 8 characters').optional(),
  kdfParams: z.object({
    algorithm: z.string().optional(),
    iterations: z.number().int().optional(),
    salt: z.string().optional(),
  }).optional(),
  initialBlob: z.object({
    version: z.string().optional(),
    iterations: z.number().int().optional(),
    salt: z.string().optional(),
    iv: z.string().optional(),
    ciphertext: z.string().optional(),
    authTag: z.string().optional(),
  }).optional(),
  payloadHash: z.string().optional(),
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

    const parseResult = RegisterSchema.safeParse(body);
    if (!parseResult.success) {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Invalid registration input',
            details: parseResult.error.flatten(),
            requestId,
          },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    const { email, password, authKey, initialBlob, payloadHash } = parseResult.data;
    const secretKey = (authKey || password) as string;
    const normalizedEmail = email.trim().toLowerCase();

    console.log(`[AUTH:REGISTER] Registration attempt for ${normalizedEmail} from IP ${clientIp} [req: ${requestId}]`);

    // SEC-03: Rate-limit BOTH the IP and normalized account identifier
    const ipAllowed = await checkRateLimit(`ip:${clientIp}`, 'auth');
    const accountAllowed = await checkRateLimit(`acct:${normalizedEmail}`, 'auth');

    if (!ipAllowed || !accountAllowed) {
      console.warn(`[AUTH:REGISTER] Rate-limited registration for ${normalizedEmail}`);
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many registration attempts. Please try again shortly.',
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
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: secretKey,
    });

    if (error) {
      console.warn(`[AUTH:REGISTER] Signup failed for ${normalizedEmail}: ${error.message}`);
      const isExisting = error.message.toLowerCase().includes('already') || error.status === 400;
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: isExisting ? 'ACCOUNT_EXISTS' : error.status?.toString() || 'AUTH_ERROR',
            message: error.message,
            requestId,
          },
        }),
        { status: isExisting ? 409 : 400, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
      );
    }

    console.log(`[AUTH:REGISTER] Success for ${normalizedEmail} (user: ${data.user?.id})`);

    const userId = data.user?.id;

    // If initialBlob is provided and session exists, seed initial vault record
    if (userId && initialBlob && data.session?.access_token) {
      try {
        const dbClient = getDatabaseClient(`Bearer ${data.session.access_token}`);
        await upsertUserSyncLog(dbClient, {
          user_id: userId,
          encrypted_blob: { ...initialBlob, revision: 1 },
          checksum: payloadHash || 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
          revision: 1,
          device_id: 'web',
          updated_at: new Date().toISOString(),
        });
      } catch (seedErr) {
        console.warn('Initial vault seed warning:', seedErr);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          user: {
            id: userId,
            email: data.user?.email || normalizedEmail,
            createdAt: data.user?.created_at || new Date().toISOString(),
          },
          vault: {
            revision: 1,
            cryptoVersion: '2',
            payloadHash: payloadHash || 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
          },
          access_token: data.session?.access_token,
          accessToken: data.session?.access_token,
          refresh_token: data.session?.refresh_token,
          expires_at: Math.floor(Date.now() / 1000) + (data.session?.expires_in || 3600),
        },
      }),
      { status: 201, headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId } }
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
