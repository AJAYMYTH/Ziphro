import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getDatabaseClient } from '../../lib/supabase';
import { authenticateRequest } from '../../lib/auth';
import { checkRateLimit, extractTrustedIp } from '../../lib/rateLimit';

const ALLOWED_ORIGINS = [
  'https://api-taskair.vercel.app',
  'https://task-air.vercel.app',
  'https://taskair.vercel.app',
  'http://localhost:4321',
  'http://localhost:3000',
];

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Request-Id',
    'Vary': 'Origin',
  };

  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

const McpEventSchema = z.object({
  deviceId: z.string().optional(),
  agentName: z.string().optional(),
  agent_name: z.string().optional(),
  toolName: z.string().optional(),
  tool_name: z.string().optional(),
  status: z.enum(['success', 'error']),
  durationMs: z.number().int().nonnegative().optional(),
  duration_ms: z.number().int().nonnegative().optional(),
  revisionAfter: z.number().int().nonnegative().optional(),
}).refine((data) => data.toolName || data.tool_name, {
  message: 'toolName is required',
});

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
          error: { code: 'RATE_LIMITED', message: 'Rate limit exceeded.', requestId },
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'BAD_REQUEST', message: 'Invalid JSON payload', requestId },
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const parseResult = McpEventSchema.safeParse(body);
    if (!parseResult.success) {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Invalid MCP event payload',
            details: parseResult.error.flatten(),
            requestId,
          },
        }),
        {
          status: 422,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const toolName = (parseResult.data.toolName || parseResult.data.tool_name)!;
    const agentName =
      parseResult.data.agentName ||
      parseResult.data.agent_name ||
      parseResult.data.deviceId ||
      'mcp-client';
    const status = parseResult.data.status;
    const durationMs =
      parseResult.data.durationMs !== undefined
        ? parseResult.data.durationMs
        : parseResult.data.duration_ms || 0;

    const databaseClient = getDatabaseClient(request.headers.get('Authorization') || '');

    const { data: record, error } = await databaseClient
      .from('mcp_events')
      .insert({
        user_id: userId,
        agent_name: agentName,
        tool_name: toolName,
        status,
        duration_ms: durationMs,
      })
      .select('id, created_at')
      .single();

    if (error) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'DB_ERROR', message: error.message, requestId },
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          id: record.id,
          recordedAt: record.created_at,
        },
      }),
      {
        status: 201,
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code: 'SERVER_ERROR',
          message: err instanceof Error ? err.message : 'Unknown error',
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

export const GET: APIRoute = async ({ request, url }) => {
  const corsHeaders = getCorsHeaders(request);
  const requestId =
    request.headers.get('x-request-id') ||
    `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  try {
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

    const limitParam = url.searchParams.get('limit');
    const limit = Math.min(Math.max(Number(limitParam) || 50, 1), 100);

    const databaseClient = getDatabaseClient(request.headers.get('Authorization') || '');

    const { data: events, error } = await databaseClient
      .from('mcp_events')
      .select('id, agent_name, tool_name, status, duration_ms, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      return new Response(
        JSON.stringify({
          success: false,
          error: { code: 'DB_ERROR', message: error.message, requestId },
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders },
        }
      );
    }

    const mappedEvents = (events || []).map((e) => ({
      id: e.id,
      agentName: e.agent_name,
      toolName: e.tool_name,
      status: e.status,
      durationMs: e.duration_ms,
      createdAt: e.created_at,
    }));

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          events: mappedEvents,
          count: mappedEvents.length,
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
          message: err instanceof Error ? err.message : 'Unknown error',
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
