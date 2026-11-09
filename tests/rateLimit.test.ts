import { describe, it, expect } from 'vitest';
import { extractTrustedIp, checkRateLimit } from '../src/lib/rateLimit.js';

describe('Hardened Rate Limiting & Trusted IP Extraction (SEC-03)', () => {
  it('extracts platform-verified Vercel forwarded IP taking the first hop', () => {
    const req = new Request('https://api.taskair.dev/auth/login', {
      headers: {
        'x-vercel-forwarded-for': '198.51.100.42, 10.0.0.1',
        'x-forwarded-for': '203.0.113.1, 10.0.0.2',
      },
    });

    const ip = extractTrustedIp(req);
    expect(ip).toBe('198.51.100.42');
  });

  it('falls back to first hop of x-forwarded-for when platform header is missing', () => {
    const req = new Request('https://api.taskair.dev/auth/login', {
      headers: {
        'x-forwarded-for': '203.0.113.88, 192.168.1.1',
      },
    });

    const ip = extractTrustedIp(req);
    expect(ip).toBe('203.0.113.88');
  });

  it('falls back to 127.0.0.1 when no forwarded headers exist', () => {
    const req = new Request('https://api.taskair.dev/auth/login');
    const ip = extractTrustedIp(req);
    expect(ip).toBe('127.0.0.1');
  });

  it('enforces in-memory sliding window limits when Redis is offline', async () => {
    const testKey = `test_acct_${Date.now()}`;

    // Limit for auth is 5 requests per minute
    for (let i = 0; i < 5; i++) {
      const allowed = await checkRateLimit(testKey, 'auth');
      expect(allowed).toBe(true);
    }

    // 6th request within window must be rejected
    const blocked = await checkRateLimit(testKey, 'auth');
    expect(blocked).toBe(false);
  });
});
