import type { APIRoute } from 'astro';
import { getDatabaseClient } from '../../lib/supabase';
import { authenticateRequest } from '../../lib/auth';
import { checkRateLimit } from '../../lib/rateLimit';

const ALLOWED_ORIGINS = [
  'https://api-taskair.vercel.app',
  'https://task-air.vercel.app',
];

function getCorsHeaders(request: Request) {
  const origin = request.headers.get('Origin') || '';
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
  };
}

export const GET: APIRoute = async ({ request }) => {
  try {
    const ip = request.headers.get('x-forwarded-for') ?? 'unknown';
    const withinLimit = await checkRateLimit(ip, 'sync');
    if (!withinLimit) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests, try again shortly.' }
      }), { 
        status: 429,
        headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
      });
    }

    const userId = await authenticateRequest(request);
    if (!userId) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Unauthorized' }
      }), { 
        status: 401,
        headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
      });
    }
    
    const databaseClient = getDatabaseClient(request.headers.get('Authorization') || '');
    const { data, error } = await databaseClient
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
        headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
      });
    }
    
    if (!data) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'NOT_FOUND', message: 'No sync data found' }
      }), { 
        status: 404,
        headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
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
      headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      success: false,
      error: { code: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unknown error' }
    }), { 
      status: 500,
      headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
    });
  }
};

export const POST = GET; // Support POST as fallback
export const OPTIONS: APIRoute = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(request)
  });
};
