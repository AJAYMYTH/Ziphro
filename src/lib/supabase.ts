import { createClient } from '@supabase/supabase-js';

// Get environment variables safely on both client and server
const getEnv = (key: string): string => {
  if (typeof process !== 'undefined' && process.env && process.env[key]) {
    return process.env[key] as string;
  }
  // @ts-ignore
  if (import.meta.env && import.meta.env[key]) {
    // @ts-ignore
    return import.meta.env[key] as string;
  }
  return '';
};

export const supabaseUrl = 
  (typeof process !== 'undefined' && process.env?.PUBLIC_SUPABASE_URL) ||
  (typeof process !== 'undefined' && process.env?.SUPABASE_URL) ||
  // @ts-ignore
  import.meta.env.PUBLIC_SUPABASE_URL ||
  // @ts-ignore
  import.meta.env.SUPABASE_URL ||
  '';

export const supabaseAnonKey = 
  (typeof process !== 'undefined' && process.env?.PUBLIC_SUPABASE_ANON_KEY) ||
  // @ts-ignore
  import.meta.env.PUBLIC_SUPABASE_ANON_KEY ||
  '';

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing required env vars: PUBLIC_SUPABASE_URL and PUBLIC_SUPABASE_ANON_KEY must both be set.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

/**
 * Normalizes an Authorization header (handling case-insensitive `Bearer ` prefixes)
 * and returns the bare token string, or empty string if absent.
 */
export function extractBearerToken(authHeader?: string): string {
  if (!authHeader) return '';
  return authHeader.replace(/^Bearer\s+/i, '').trim();
}

export function getSupabaseClient(authHeader?: string) {
  const token = extractBearerToken(authHeader);
  if (token) {
    return createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
  }
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

// Service role client for operations that bypass RLS (if needed on the server)
export function getServiceRoleClient() {
  const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for service-role operations.');
  }
  return createClient(supabaseUrl, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

// Database client that dynamically selects the client based on token type
export function getDatabaseClient(authHeader?: string) {
  const token = extractBearerToken(authHeader);
  if (token.startsWith('tok_') || token.startsWith('zp_live_')) {
    return getServiceRoleClient();
  }
  return getSupabaseClient(authHeader);
}
