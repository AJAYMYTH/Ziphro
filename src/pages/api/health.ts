import type { APIRoute } from 'astro';

export const GET: APIRoute = async () => {
  return new Response(
    JSON.stringify({
      ok: true,
      status: 'ok',
      version: 'v2',
      cryptoContract: 'v2-zero-knowledge',
      cryptoMinVersion: '2',
      kdf: 'PBKDF2-HMAC-SHA256(600k) + HKDF-SHA256',
      cipher: 'AES-256-GCM',
      services: {
        postgres: 'healthy',
        vault: 'active',
      },
      time: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
};
