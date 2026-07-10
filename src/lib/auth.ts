import { getSupabaseClient, getServiceRoleClient } from './supabase';

async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Authenticates an incoming API request by checking either:
 * 1. A valid Supabase JWT access token
 * 2. A valid device sync_token in the devices table
 * Returns the user_id if authenticated, or null otherwise.
 */
export async function authenticateRequest(request: Request): Promise<string | null> {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }
  
  const token = authHeader.replace('Bearer ', '');
  if (!token) {
    return null;
  }
  
  try {
    // 1. Try standard Supabase Auth JWT
    const supabase = getSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (user && !error) {
      return user.id;
    }
  } catch (err) {
    // Suppress error and fallback to sync_token check
  }
  
  try {
    // 2. Try device sync_token_hash (bypasses RLS check for authentication verification)
    const serviceClient = getServiceRoleClient();
    const tokenHash = await hashToken(token);
    const { data: device } = await serviceClient
      .from('devices')
      .select('user_id, expires_at')
      .eq('sync_token_hash', tokenHash)
      .maybeSingle();
      
    if (device && (!device.expires_at || new Date(device.expires_at) > new Date())) {
      return device.user_id;
    }
  } catch (err) {
    console.error('Auth verification error:', err);
  }
  
  return null;
}
