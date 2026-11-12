import { defineMiddleware } from 'astro:middleware';

function applySecurityHeaders(headers: Headers, isSensitiveRoute: boolean): void {
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');

  if (isSensitiveRoute) {
    headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    headers.set('Pragma', 'no-cache');
  }
}

export const onRequest = defineMiddleware(async (context, next) => {
  const start = performance.now();
  const { request, url } = context;
  const method = request.method;
  const path = url.pathname;

  // Extract client IP safely
  const clientIp =
    request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    '127.0.0.1';

  const isAuthOrApi =
    path.startsWith('/auth') ||
    path.startsWith('/sync') ||
    path.startsWith('/api') ||
    path === '/login' ||
    path === '/register' ||
    path.startsWith('/dashboard') ||
    path.startsWith('/settings') ||
    path.startsWith('/onboarding') ||
    path === '/cli-auth' ||
    path.startsWith('/mcp');

  const response = await next();

  try {
    applySecurityHeaders(response.headers, isAuthOrApi);
  } catch {
    // Fallback if a response has immutable headers (e.g., Response.redirect)
    const clonedHeaders = new Headers(response.headers);
    applySecurityHeaders(clonedHeaders, isAuthOrApi);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: clonedHeaders,
    });
  }

  const duration = Math.round(performance.now() - start);
  const status = response.status;

  if (isAuthOrApi) {
    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const statusPrefix = status >= 500 ? '❌ [ERR 5xx]' : status >= 400 ? '⚠️ [WARN 4xx]' : '✅ [OK 2xx]';
    console.log(
      `[Ziphro Server] ${statusPrefix} ${timestamp} | ${method} ${path} | IP: ${clientIp} | Status: ${status} (${duration}ms)`
    );
  }

  return response;
});
