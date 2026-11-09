import type { APIRoute } from 'astro';
import { getSupabaseClient, getDatabaseClient } from '../../lib/supabase';

export const GET: APIRoute = async ({ request }) => {
  const requestId = request.headers.get('x-request-id') || `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  try {
    const authHeader = request.headers.get('Authorization') || '';
    const supabase = getSupabaseClient(authHeader);
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'UNAUTHENTICATED', message: error?.message || 'Unauthorized', requestId },
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId },
        }
      );
    }

    // Determine auth mode
    const isDeviceToken = authHeader.includes('ta_live_') || authHeader.includes('tok_');
    const authMode = isDeviceToken ? 'device_token' : 'web_jwt';

    // Query vault revision
    let vaultRevision = 1;
    try {
      const db = getDatabaseClient(authHeader);
      const { data: syncLog } = await db
        .from('sync_logs')
        .select('revision, device_id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (syncLog?.revision) {
        vaultRevision = syncLog.revision;
      }
    } catch {
      // Default to 1
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          id: user.id,
          userId: user.id,
          email: user.email,
          authMode,
          vaultRevision,
        },
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId },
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
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId },
      }
    );
  }
};

export const POST = GET;
