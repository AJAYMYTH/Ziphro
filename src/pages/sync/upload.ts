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
    
    const serviceClient = getServiceRoleClient();
    
    // Resolve device_id to a valid UUID (sync_logs.device_id is a UUID column)
    let finalDeviceId = device_id;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!finalDeviceId || !uuidRegex.test(finalDeviceId)) {
      const authHeader = request.headers.get('Authorization') || '';
      const token = authHeader.replace('Bearer ', '');
      
      const { data: dev } = await serviceClient
        .from('devices')
        .select('id')
        .eq('sync_token', token)
        .maybeSingle();
        
      if (dev) {
        finalDeviceId = dev.id;
      } else {
        const { data: firstDev } = await serviceClient
          .from('devices')
          .select('id')
          .eq('user_id', userId)
          .limit(1);
          
        if (firstDev && firstDev.length > 0) {
          finalDeviceId = firstDev[0].id;
        } else {
          finalDeviceId = '00000000-0000-0000-0000-000000000000';
        }
      }
    }
    
    // Trigger backup to Google Drive
    const driveService = new DriveService();
    const gdriveFileId = await driveService.uploadTaskBundle(userId, encrypted_blob, checksum);
    
    // Upsert the sync log for the user using service role client
    const { data, error } = await serviceClient.from('sync_logs').upsert({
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
