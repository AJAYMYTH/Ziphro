import type { APIRoute } from 'astro';
import { getServiceRoleClient } from '../../lib/supabase';
import { authenticateRequest } from '../../lib/auth';

export const GET: APIRoute = async ({ request }) => {
  try {
    const userId = await authenticateRequest(request);
    if (!userId) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Unauthorized' }
      }), { 
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    const serviceClient = getServiceRoleClient();
    const { data, error } = await serviceClient
      .from('sync_logs')
      .select('encrypted_blob, checksum, updated_at')
      .eq('user_id', userId)
      .maybeSingle();
      
    if (error) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'DB_ERROR', message: error.message }
      }), { 
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    if (!data) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'NOT_FOUND', message: 'No sync data found' }
      }), { 
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    return new Response(JSON.stringify({
      success: true,
      data: {
        encrypted_blob: data.encrypted_blob,
        checksum: data.checksum,
        updated_at: data.updated_at
      }
    }), { 
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      success: false,
      error: { code: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unknown error' }
    }), { 
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

export const POST = GET; // Support POST as fallback
export const OPTIONS: APIRoute = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    }
  });
};
