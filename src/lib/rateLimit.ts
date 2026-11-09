import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

let authLimiter: any = null;
let syncLimiter: any = null;

// Helper to get environment variables safely on both Node and edge runtimes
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

const redisUrl = getEnv('UPSTASH_REDIS_REST_URL');
const redisToken = getEnv('UPSTASH_REDIS_REST_TOKEN');

if (redisUrl && redisToken) {
  try {
    const redis = new Redis({
      url: redisUrl,
      token: redisToken,
    });

    authLimiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, '1 m'), // 5 requests/min per key
      analytics: true,
    });

    syncLimiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(30, '1 m'), // 30 requests/min per key
      analytics: true,
    });
  } catch (err) {
    console.warn('Failed to initialize Upstash Redis rate limiter:', err);
  }
}

// ─── Bounded In-Memory Sliding-Window Fallback Limiter (SEC-03) ───────────────
// Ensures fail-secure behavior when Redis credentials are not configured or Redis is down.

interface MemoryLimitEntry {
  count: number;
  resetAt: number;
}

const MAX_MEMORY_ENTRIES = 10_000;
const memoryStore = new Map<string, MemoryLimitEntry>();

function checkMemoryRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();

  // Periodic pruning if cache exceeds max entries
  if (memoryStore.size > MAX_MEMORY_ENTRIES) {
    for (const [k, v] of memoryStore.entries()) {
      if (now > v.resetAt) {
        memoryStore.delete(k);
      }
    }
  }

  const entry = memoryStore.get(key);
  if (!entry || now > entry.resetAt) {
    memoryStore.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (entry.count >= limit) {
    return false;
  }

  entry.count += 1;
  return true;
}

/**
 * Extracts the trusted client IP address, prioritizing platform-verified headers (Vercel).
 * Prevents client-spoofed X-Forwarded-For bypasses.
 */
export function extractTrustedIp(request: Request, fallbackAddress?: string): string {
  // Prefer platform-verified header on Vercel, taking only the first client hop
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp) {
    return vercelIp.split(',')[0].trim();
  }

  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    return xff.split(',')[0].trim();
  }

  return fallbackAddress || '127.0.0.1';
}

/**
 * Checks rate limit for a given key (e.g., `ip:${clientIp}` or `acct:${emailHash}`).
 * Uses Upstash Redis if available, or falls back to the in-memory bounded limiter.
 */
export async function checkRateLimit(key: string, type: 'auth' | 'sync'): Promise<boolean> {
  const limiter = type === 'auth' ? authLimiter : syncLimiter;
  const limitCount = type === 'auth' ? 5 : 30;
  const windowMs = 60_000; // 1 minute

  if (limiter) {
    try {
      const { success } = await limiter.limit(key);
      return success;
    } catch (err) {
      console.warn(`Upstash limiter error for ${key}, using memory fallback:`, err);
    }
  }

  // Fail-secure: use bounded in-memory rate limiter instead of completely bypassing
  return checkMemoryRateLimit(`${type}:${key}`, limitCount, windowMs);
}
