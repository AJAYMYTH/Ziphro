/**
 * Validates that a redirect target is a strictly relative on-site path
 * and rejects protocol-relative or scheme-injected URLs.
 */
export function getSafeRedirectPath(search: string, fallback = '/dashboard'): string {
  const params = new URLSearchParams(search);
  const raw = params.get('redirect') || fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\') || raw.includes(':\\')) {
    return fallback;
  }
  return raw;
}

/**
 * Basic structural email format check for client-side auth form validation.
 */
export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export interface PasswordStrengthResult {
  level: 0 | 1 | 2 | 3 | 4;
  label: '' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  toneClass: '' | 'is-weak' | 'is-fair' | 'is-good' | 'is-strong';
}

/**
 * Computes human-readable password strength for registration guidance.
 */
export function evaluatePasswordStrength(pw: string): PasswordStrengthResult {
  if (!pw) return { level: 0, label: '', toneClass: '' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score += 1;

  if (pw.length < 8 || score <= 1) {
    return { level: 1, label: 'Weak', toneClass: 'is-weak' };
  }
  if (score === 2) {
    return { level: 2, label: 'Fair', toneClass: 'is-fair' };
  }
  if (score === 3) {
    return { level: 3, label: 'Good', toneClass: 'is-good' };
  }
  return { level: 4, label: 'Strong', toneClass: 'is-strong' };
}

