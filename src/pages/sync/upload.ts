import type { APIRoute } from 'astro';
import { getDatabaseClient } from '../../lib/supabase';
import { authenticateRequest } from '../../lib/auth';
import { DriveService } from '../../lib/drive';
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
    
    const { encrypted_blob, checksum, expected_checksum, device_id } = await request.json();
    const databaseClient = getDatabaseClient(request.headers.get('Authorization') || '');

    // Check for concurrency conflict (P8)
    if (expected_checksum) {
      const { data: current } = await databaseClient
        .from('sync_logs')
        .select('checksum')
        .eq('user_id', userId)
        .maybeSingle();

      if (current && current.checksum !== expected_checksum) {
        return new Response(JSON.stringify({
          success: false,
          error: { code: 'CONFLICT', message: 'Task list was modified by another device.' }
        }), { 
          status: 409,
          headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
        });
      }
    }
    
    // Resolve device_id to a valid UUID (sync_logs.device_id is a UUID column and has a FK to devices.id)
    let finalDeviceId = device_id;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let deviceExists = false;

    if (finalDeviceId && uuidRegex.test(finalDeviceId)) {
      const { data: devCheck } = await databaseClient
        .from('devices')
        .select('id')
        .eq('id', finalDeviceId)
        .eq('user_id', userId)
        .maybeSingle();
      if (devCheck) {
        deviceExists = true;
      }
    }

    if (!deviceExists) {
      const authHeader = request.headers.get('Authorization') || '';
      const token = authHeader.replace('Bearer ', '');
      const tokenHash = await hashToken(token);
      
      const { data: dev } = await databaseClient
        .from('devices')
        .select('id')
        .eq('sync_token_hash', tokenHash)
        .eq('user_id', userId)
        .maybeSingle();
        
      if (dev) {
        finalDeviceId = dev.id;
      } else {
        const { data: firstDev } = await databaseClient
          .from('devices')
          .select('id')
          .eq('user_id', userId)
          .limit(1);
          
        if (firstDev && firstDev.length > 0) {
          finalDeviceId = firstDev[0].id;
        } else {
          // No device exists for this user, insert a fallback device row to satisfy foreign key constraint
          const fallbackToken = generateSyncToken();
          const fallbackTokenHash = await hashToken(fallbackToken);
          const { data: newDev, error: devError } = await databaseClient
            .from('devices')
            .insert({
              user_id: userId,
              device_name: 'System Fallback',
              platform: 'web',
              sync_token_hash: fallbackTokenHash,
              expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24 * 90).toISOString() // 90-day default
            })
            .select('id')
            .single();
            
          if (newDev) {
            finalDeviceId = newDev.id;
          } else {
            console.error('Failed to create fallback device:', devError);
            throw new Error(`Device verification failed: no valid device could be resolved or created. Error: ${devError?.message || 'unknown'}`);
          }
        }
      }
    }
    
    // Trigger backup to Google Drive
    const driveService = new DriveService();
    const gdriveFileId = await driveService.uploadTaskBundle(userId, encrypted_blob, checksum);
    
    // Upsert the sync log for the user using database client
    const { data, error } = await databaseClient.from('sync_logs').upsert({
      user_id: userId,
      device_id: finalDeviceId,
      file_id: gdriveFileId,
      checksum,
      encrypted_blob,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' }).select().single();
    
    if (error) {
      return new Response(JSON.stringify({
        success: false,
        error: { code: 'DB_ERROR', message: error.message }
      }), { 
        status: 400,
        headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
      });
    }
    
    return new Response(JSON.stringify({
      success: true,
      data: {
        user_id: userId,
        device_id: finalDeviceId,
        file_id: 'supabase',
        checksum,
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

export const OPTIONS: APIRoute = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(request)
  });
};
