import { describe, it, expect } from 'vitest';
import { CLI_VERSION, isOutdated } from '../cli/src/lib/version.js';

describe('CLI version & SemVer prerelease comparison', () => {
  it('exposes the 2.0.0-preview.2 release version', () => {
    expect(CLI_VERSION).toBe('2.0.0-preview.2');
  });

  it('treats prereleases as older than matching stable releases', () => {
    expect(isOutdated('2.0.0-preview.0', '2.0.0')).toBe(true);
    expect(isOutdated('2.0.0', '2.0.0-preview.0')).toBe(false);
  });

  it('compares prerelease increments and major/minor bumps accurately', () => {
    expect(isOutdated('2.0.0-preview.0', '2.0.0-preview.1')).toBe(true);
    expect(isOutdated('2.0.0-preview.1', '2.0.0-preview.0')).toBe(false);
    expect(isOutdated('2.0.0-preview.0', '2.0.0-preview.0')).toBe(false);
    expect(isOutdated('1.9.9', '2.0.0-preview.0')).toBe(true);
    expect(isOutdated('2.0.0-preview.0', '2.1.0')).toBe(true);
  });
});
