import { describe, expect, it } from 'vitest';
import {
  evaluatePasswordStrength,
  getSafeRedirectPath,
  isValidEmailFormat,
} from '../src/lib/authHelpers';

describe('authHelpers', () => {
  describe('getSafeRedirectPath', () => {
    it('allows internal relative paths with query strings', () => {
      expect(getSafeRedirectPath('?redirect=/dashboard')).toBe('/dashboard');
      expect(getSafeRedirectPath('?redirect=/cli-auth?session_id=abc123')).toBe('/cli-auth?session_id=abc123');
      expect(getSafeRedirectPath('')).toBe('/dashboard');
    });

    it('blocks protocol-relative, backslash, and external redirect URLs', () => {
      expect(getSafeRedirectPath('?redirect=//evil.example.com')).toBe('/dashboard');
      expect(getSafeRedirectPath('?redirect=/\\evil.example.com')).toBe('/dashboard');
      expect(getSafeRedirectPath('?redirect=https://evil.example.com/steal')).toBe('/dashboard');
      expect(getSafeRedirectPath('?redirect=javascript:alert(1)')).toBe('/dashboard');
    });
  });

  describe('isValidEmailFormat', () => {
    it('accepts standard email formats and ignores outer whitespace', () => {
      expect(isValidEmailFormat('alice@ziphro.dev')).toBe(true);
      expect(isValidEmailFormat('  bob+work@sub.domain.io  ')).toBe(true);
    });

    it('rejects malformed addresses', () => {
      expect(isValidEmailFormat('')).toBe(false);
      expect(isValidEmailFormat('not-an-email')).toBe(false);
      expect(isValidEmailFormat('user@domain')).toBe(false);
      expect(isValidEmailFormat('@example.com')).toBe(false);
    });
  });

  describe('evaluatePasswordStrength', () => {
    it('classifies empty, weak, fair, good, and strong passwords', () => {
      expect(evaluatePasswordStrength('')).toEqual({ level: 0, label: '', toneClass: '' });
      expect(evaluatePasswordStrength('short')).toMatchObject({ level: 1, label: 'Weak' });
      expect(evaluatePasswordStrength('lowercase1')).toMatchObject({ level: 1, label: 'Weak' });
      expect(evaluatePasswordStrength('SimplePass')).toMatchObject({ level: 2, label: 'Fair' });
      expect(evaluatePasswordStrength('BetterPass1!')).toMatchObject({ level: 4, label: 'Strong' });
    });
  });
});

