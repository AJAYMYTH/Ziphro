import { getSupabaseClient, getServiceRoleClient } from './supabase';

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
    // 2. Try device sync_token (bypasses RLS check for authentication verification)
    const serviceClient = getServiceRoleClient();
    const { data: device } = await serviceClient
      .from('devices')
      .select('user_id')
      .eq('sync_token', token)
      .maybeSingle();
      
    if (device) {
      return device.user_id;
    }
  } catch (err) {
    console.error('Auth verification error:', err);
  }
  
  return null;
}
