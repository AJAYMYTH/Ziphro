import { describe, it, expect } from 'vitest';
import {
  validateLoopbackCallbackUrl,
  validateLoopbackPort,
  sanitizeDisplayLabel,
} from '../src/lib/security';

describe('security helpers: loopback validation & input sanitization', () => {
  describe('validateLoopbackCallbackUrl', () => {
    it('accepts valid HTTP loopback URLs on explicit TCP ports', () => {
      const ipv4 = validateLoopbackCallbackUrl('http://127.0.0.1:43210/callback');
      expect(ipv4?.hostname).toBe('127.0.0.1');
      expect(ipv4?.port).toBe('43210');

      const local = validateLoopbackCallbackUrl('http://localhost:8080/auth/cb');
      expect(local?.hostname).toBe('localhost');
      expect(local?.port).toBe('8080');

      const ipv6 = validateLoopbackCallbackUrl('http://[::1]:9000/callback');
      expect(ipv6?.hostname).toBe('[::1]');
      expect(ipv6?.port).toBe('9000');
    });

    it('blocks non-loopback domains, non-http schemes, userinfo credentials, and missing/invalid ports', () => {
      expect(validateLoopbackCallbackUrl('https://evil.com:8080/steal')).toBeNull();
      expect(validateLoopbackCallbackUrl('http://evil.com:8080/steal')).toBeNull();
      expect(validateLoopbackCallbackUrl('http://127.0.0.1.evil.com:8080/cb')).toBeNull();
      expect(validateLoopbackCallbackUrl('https://127.0.0.1:8080/cb')).toBeNull();
      expect(validateLoopbackCallbackUrl('javascript:alert(1)')).toBeNull();
      expect(validateLoopbackCallbackUrl('http://user:pass@127.0.0.1:8080/cb')).toBeNull();
      expect(validateLoopbackCallbackUrl('http://127.0.0.1/callback')).toBeNull();
      expect(validateLoopbackCallbackUrl('http://127.0.0.1:70000/callback')).toBeNull();
      expect(validateLoopbackCallbackUrl('')).toBeNull();
      expect(validateLoopbackCallbackUrl(null)).toBeNull();
    });
  });

  describe('validateLoopbackPort', () => {
    it('accepts valid TCP ports 1..65535 and rejects injections or out-of-range ports', () => {
      expect(validateLoopbackPort('1')).toBe(1);
      expect(validateLoopbackPort('8080')).toBe(8080);
      expect(validateLoopbackPort(65535)).toBe(65535);

      expect(validateLoopbackPort('0')).toBeNull();
      expect(validateLoopbackPort('65536')).toBeNull();
      expect(validateLoopbackPort('-1')).toBeNull();
      expect(validateLoopbackPort('8080/evil.com')).toBeNull();
      expect(validateLoopbackPort('80@attacker.com')).toBeNull();
      expect(validateLoopbackPort('abc')).toBeNull();
      expect(validateLoopbackPort(null)).toBeNull();
      expect(validateLoopbackPort(undefined)).toBeNull();
    });
  });

  describe('sanitizeDisplayLabel', () => {
    it('strips control characters, trims whitespace, and enforces max length', () => {
      expect(sanitizeDisplayLabel('  MacBook\u0000 Pro\n\r\t  ')).toBe('MacBook Pro');
      expect(sanitizeDisplayLabel('A'.repeat(120), 40)).toHaveLength(40);
    });
  });
});

