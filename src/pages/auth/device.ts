import type { APIRoute } from 'astro';
import { getSupabaseClient } from '../../lib/supabase';
import { checkRateLimit } from '../../lib/rateLimit';

function generateDeviceId(): string {
  return crypto.randomUUID();
}

function generateSyncToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return 'tok_' + Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const ip = request.headers.get('x-forwarded-for') ?? 'unknown';
    const withinLimit = await checkRateLimit(ip, 'auth');
    if (!withinLimit) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests, try again shortly.' }
      }), { 
        status: 429,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const authHeader = request.headers.get('Authorization') || '';
    const supabase = getSupabaseClient(authHeader);
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'UNAUTHORIZED', message: userError?.message || 'Unauthorized' }
      }), { 
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    const { device_name, platform } = await request.json();
    const syncToken = generateSyncToken();
    const syncTokenHash = await hashToken(syncToken);
    const deviceId = generateDeviceId();
    
    const { data, error } = await supabase.from('devices').insert({
      id: deviceId,
      user_id: user.id,
      device_name,
      platform,
      sync_token_hash: syncTokenHash,
      expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24 * 90).toISOString() // 90-day expiry
    }).select().single();
    
    if (error) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'DB_ERROR', message: error.message }
      }), { 
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    return new Response(JSON.stringify({
      success: true,
      data: {
        id: deviceId,
        sync_token: syncToken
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

export const GET: APIRoute = async ({ request }) => {
  try {
    const authHeader = request.headers.get('Authorization') || '';
    const supabase = getSupabaseClient(authHeader);
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'UNAUTHORIZED', message: userError?.message || 'Unauthorized' }
      }), { 
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    const { data, error } = await supabase
      .from('devices')
      .select('id, device_name, platform, created_at')
      .eq('user_id', user.id);
      
    if (error) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'DB_ERROR', message: error.message }
      }), { 
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    return new Response(JSON.stringify({
      success: true,
      data: data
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

export const DELETE: APIRoute = async ({ request }) => {
  try {
    const authHeader = request.headers.get('Authorization') || '';
    const supabase = getSupabaseClient(authHeader);
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError || !user) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'UNAUTHORIZED', message: userError?.message || 'Unauthorized' }
      }), { 
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    const url = new URL(request.url);
    const deviceId = url.searchParams.get('id');
    const revokeAll = url.searchParams.get('all') === 'true';
    
    let query = supabase.from('devices').delete().eq('user_id', user.id);
    if (!revokeAll) {
      if (!deviceId) {
        return new Response(JSON.stringify({
          success: false,
          error: { code: 'BAD_REQUEST', message: 'Missing device id or all=true' }
        }), { 
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      query = query.eq('id', deviceId);
    }
    
    const { error } = await query;
    
    if (error) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'DB_ERROR', message: error.message }
      }), { 
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    return new Response(JSON.stringify({
      success: true,
      message: revokeAll ? 'All devices revoked successfully' : 'Device revoked successfully'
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
