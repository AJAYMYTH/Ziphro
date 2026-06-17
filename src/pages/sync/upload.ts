import type { APIRoute } from 'astro';
import { getServiceRoleClient } from '../../lib/supabase';
import { authenticateRequest } from '../../lib/auth';
import { DriveService } from '../../lib/drive';

export const POST: APIRoute = async ({ request }) => {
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
    
    const { encrypted_blob, checksum, device_id } = await request.json();
    
    // Trigger backup to Google Drive
    const driveService = new DriveService();
    const gdriveFileId = await driveService.uploadTaskBundle(userId, encrypted_blob, checksum);
    
    const serviceClient = getServiceRoleClient();
    
    // Upsert the sync log for the user using service role client (bypasses direct client RLS restriction)
    const { data, error } = await serviceClient.from('sync_logs').upsert({
      user_id: userId,
      device_id: device_id || 'web',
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
        headers: { 'Content-Type': 'application/json' }
      });
    }
    
    return new Response(JSON.stringify({
      success: true,
      data: {
        user_id: userId,
        device_id: device_id || 'web',
        file_id: 'supabase',
        checksum,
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
