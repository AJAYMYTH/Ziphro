import type { APIRoute } from 'astro';
import { getSupabaseClient } from '../../lib/supabase';
import { checkRateLimit } from '../../lib/rateLimit';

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

    const { email, password } = await request.json();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    
    if (error) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: error.status?.toString() || 'AUTH_ERROR', message: error.message }
      }), { 
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    return new Response(JSON.stringify({
      success: true,
      data: {
        access_token: data.session?.access_token,
        refresh_token: data.session?.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + (data.session?.expires_in || 3600),
        user: {
          id: data.user?.id,
          email: data.user?.email,
          display_name: data.user?.user_metadata?.display_name || ''
        }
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
