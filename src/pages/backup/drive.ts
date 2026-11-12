import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getDatabaseClient } from '../../lib/supabase';
import { authenticateRequest } from '../../lib/auth';
import { GoogleDriveProvider, DriveService } from '../../lib/drive';
import { checkRateLimit, extractTrustedIp } from '../../lib/rateLimit';
import { fetchUserSyncLog, resolveSyncRevision } from '../../lib/syncLogs';

const ALLOWED_ORIGINS = [
  'https://api-ziphro.vercel.app',
  'https://ziphro.dev',
  'https://ziphro.vercel.app',
  'http://localhost:4321',
  'http://localhost:3000',
];

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Drive-Token, X-Request-Id',
    'Vary': 'Origin',
  };

  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

const BackupDriveSchema = z.object({
  driveAccessToken: z.string().optional(),
  revision: z.number().int().nonnegative().optional(),
  payloadHash: z.string().optional(),
  encryptedPayload: z.any().optional(),
}).optional();

export const POST: APIRoute = async ({ request }) => {
  const corsHeaders = getCorsHeaders(request);
  const requestId =
    request.headers.get('x-request-id') ||
    `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  try {
    const clientIp = extractTrustedIp(request);
    const withinLimit = await checkRateLimit(`ip:${clientIp}`, 'sync');
    if (!withinLimit) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests, try again shortly.', requestId },
        }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const userId = await authenticateRequest(request);
    if (!userId) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Unauthorized', requestId },
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    let parsedBody: z.infer<typeof BackupDriveSchema> = undefined;
    try {
      const text = await request.text();
      if (text && text.trim().length > 0) {
        parsedBody = BackupDriveSchema.parse(JSON.parse(text));
      }
    } catch {
      // Body is optional
    }

    const driveAccessToken =
      request.headers.get('x-drive-token') || parsedBody?.driveAccessToken;

    const databaseClient = getDatabaseClient(request.headers.get('Authorization') || '');

    // Resolve encrypted blob to backup: from body or latest sync_logs
    let blobToBackup = parsedBody?.encryptedPayload;
    let checksum = parsedBody?.payloadHash || '';
    let revision = parsedBody?.revision || 1;

    if (!blobToBackup) {
      const { data: latestLog, error: logError } = await fetchUserSyncLog(databaseClient, userId, [
        'encrypted_blob',
        'checksum',
        'revision',
      ]);

      if (logError || !latestLog || !latestLog.encrypted_blob) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'NOT_FOUND',
              message: 'No encrypted vault found to back up to Google Drive.',
              requestId,
            },
          }),
          {
            status: 404,
            headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
          }
        );
      }

      blobToBackup = latestLog.encrypted_blob;
      checksum = latestLog.checksum;
      revision = resolveSyncRevision(latestLog, 1);
    }

    let fileId: string;
    let providerName: string;

    if (driveAccessToken) {
      const provider = new GoogleDriveProvider(driveAccessToken);
      providerName = provider.name;
      fileId = await provider.uploadTaskBundle(userId, blobToBackup, checksum, revision);
    } else {
      const driveService = new DriveService();
      providerName = 'Google Drive (appDataFolder)';
      fileId = await driveService.uploadTaskBundle(userId, blobToBackup, checksum, revision);
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          fileId,
          provider: providerName,
          revision,
          backedUpAt: new Date().toISOString(),
        },
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code: 'SERVER_ERROR',
          message: err instanceof Error ? err.message : 'Unknown backup error',
          requestId,
        },
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
      }
    );
  }
};

export const OPTIONS: APIRoute = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
};
