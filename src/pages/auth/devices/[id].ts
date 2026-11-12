import type { APIRoute } from 'astro';
import { getSupabaseClient } from '../../../lib/supabase';

export const DELETE: APIRoute = async ({ request, params }) => {
  const requestId = request.headers.get('x-request-id') || `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const deviceId = params.id;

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

    if (!deviceId || !/^[a-zA-Z0-9_-]{4,100}$/.test(deviceId)) {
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
        data: { deviceId, revoked: true },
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
