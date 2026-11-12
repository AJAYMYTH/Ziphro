import type { APIRoute } from 'astro';
import { getSupabaseClient, getDatabaseClient } from '../../lib/supabase';
import { authenticateRequest } from '../../lib/auth';
import { fetchUserSyncLog, resolveSyncRevision } from '../../lib/syncLogs';

export const GET: APIRoute = async ({ request }) => {
  const requestId = request.headers.get('x-request-id') || `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  try {
    const authHeader = request.headers.get('Authorization') || '';
    const supabase = getSupabaseClient(authHeader);
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    let userId = user && !error ? user.id : null;
    const userEmail = user && !error ? user.email : undefined;

    if (!userId) {
      userId = await authenticateRequest(request);
    }

    if (!userId) {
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
    const isDeviceToken = authHeader.includes('zp_live_') || authHeader.includes('tok_');
    const authMode = isDeviceToken ? 'device_token' : 'web_jwt';

    // Query vault revision
    let vaultRevision = 1;
    try {
      const db = getDatabaseClient(authHeader);
      const { data: syncLog } = await fetchUserSyncLog(db, userId, ['revision', 'device_id']);

      if (syncLog) {
        vaultRevision = resolveSyncRevision(syncLog, 1);
      }
    } catch {
      // Default to 1
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          id: userId,
          userId,
          email: userEmail,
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
