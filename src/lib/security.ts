const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Validates that a local CLI OAuth/token callback target points exclusively to
 * an HTTP loopback address on a valid TCP port (preventing open redirects and
 * credential exfiltration).
 */
export function validateLoopbackCallbackUrl(rawUrl: string | null | undefined): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:') return null;
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  if (parsed.username || parsed.password) return null;

  const port = validateLoopbackPort(parsed.port);
  if (!port) return null;

  return parsed;
}

/**
 * Validates a local callback TCP port number (1-65535).
 */
export function validateLoopbackPort(rawPort: string | number | null | undefined): number | null {
  if (rawPort === null || rawPort === undefined) return null;
  const str = String(rawPort).trim();
  if (!/^\d{1,5}$/.test(str)) return null;
  const port = Number(str);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return port;
}

/**
 * Strips ASCII control characters from user-provided display labels (e.g., device names).
 */
export function sanitizeDisplayLabel(input: string, maxLength: number = 80): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

