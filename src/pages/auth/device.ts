import type { APIRoute } from 'astro';
import { getSupabaseClient } from '../../lib/supabase';

// Helper to generate UUID-like string if not importing uuid library
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

export const POST: APIRoute = async ({ request }) => {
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
    
    const { device_name, platform } = await request.json();
    const syncToken = 'tok_' + generateUUID().replace(/-/g, '');
    const deviceId = generateUUID();
    
    const { data, error } = await supabase.from('devices').insert({
      id: deviceId,
      user_id: user.id,
      device_name,
      platform,
      sync_token: syncToken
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
