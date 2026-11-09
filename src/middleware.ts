import { defineMiddleware } from 'astro:middleware';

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
    path.startsWith('/mcp');

  const response = await next();

  const duration = Math.round(performance.now() - start);
  const status = response.status;

  if (isAuthOrApi) {
    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const statusPrefix = status >= 500 ? '❌ [ERR 5xx]' : status >= 400 ? '⚠️ [WARN 4xx]' : '✅ [OK 2xx]';
    console.log(
      `[TaskAir Server] ${statusPrefix} ${timestamp} | ${method} ${path} | IP: ${clientIp} | Status: ${status} (${duration}ms)`
    );
  }

  return response;
});
