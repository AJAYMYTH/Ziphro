export const CLI_VERSION = '2.0.0-preview.2';

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

function parseSemver(version: string): ParsedSemver {
  const cleaned = version.trim().replace(/^v/i, '').split('+')[0] ?? '';
  const dashIndex = cleaned.indexOf('-');
  const core = dashIndex === -1 ? cleaned : cleaned.slice(0, dashIndex);
  const pre = dashIndex === -1 ? '' : cleaned.slice(dashIndex + 1);
  const [major = 0, minor = 0, patch = 0] = core.split('.').map((part) => {
    const num = Number.parseInt(part, 10);
    return Number.isNaN(num) ? 0 : num;
  });

  return {
    major,
    minor,
    patch,
    prerelease: pre ? pre.split('.').filter(Boolean) : [],
  };
}

/**
 * Compare two SemVer strings (including prerelease tags like 2.0.0-preview.0 vs 2.0.0).
 * Returns true if `latest` is strictly newer than `current`.
 */
export function isOutdated(current: string, latest: string): boolean {
  if (!current) return true;
  if (!latest) return false;

  const c = parseSemver(current);
  const l = parseSemver(latest);

  if (l.major !== c.major) return l.major > c.major;
  if (l.minor !== c.minor) return l.minor > c.minor;
  if (l.patch !== c.patch) return l.patch > c.patch;

  // Equal core version: a stable release is newer than any prerelease
  if (c.prerelease.length > 0 && l.prerelease.length === 0) return true;
  if (c.prerelease.length === 0 && l.prerelease.length > 0) return false;

  const maxLen = Math.max(c.prerelease.length, l.prerelease.length);
  for (let i = 0; i < maxLen; i++) {
    const cId = c.prerelease[i];
    const lId = l.prerelease[i];
    if (cId === undefined && lId !== undefined) return true;
    if (cId !== undefined && lId === undefined) return false;
    if (cId === lId) continue;

    const cIsNum = /^\d+$/.test(cId!);
    const lIsNum = /^\d+$/.test(lId!);
    if (cIsNum && lIsNum) {
      return Number(lId) > Number(cId);
    }
    if (cIsNum !== lIsNum) {
      // SemVer 2.0.0: numeric identifiers always have lower precedence than non-numeric
      return !lIsNum;
    }
    return lId! > cId!;
  }

  return false;
}
