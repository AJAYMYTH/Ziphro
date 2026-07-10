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
} else {
  console.warn('Upstash Redis env vars missing (UPSTASH_REDIS_REST_URL/TOKEN). Rate limiting is disabled.');
}

/**
 * Checks the rate limit for a given IP.
 * Fails open (returns true) if Upstash is not configured or fails.
 */
export async function checkRateLimit(ip: string, type: 'auth' | 'sync'): Promise<boolean> {
  const limiter = type === 'auth' ? authLimiter : syncLimiter;
  if (!limiter) {
    return true; // Bypass rate limit if not configured/initialized
  }
  try {
    const { success } = await limiter.limit(ip);
    return success;
  } catch (err) {
    console.error(`Rate limiter error for ${type}:`, err);
    return true; // Bypass on error so we don't block users
  }
}
