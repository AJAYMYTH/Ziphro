import React, { useState } from 'react';

type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'npx';

const COMMANDS: Record<PackageManager, string> = {
  npm: 'npm install -g taskair-cli',
  pnpm: 'pnpm add -g taskair-cli',
  yarn: 'yarn global add taskair-cli',
  npx: 'npx taskair-mcp',
};

export default function QuickstartHub() {
  const [pm, setPm] = useState<PackageManager>('npm');
  const [copied, setCopied] = useState(false);

  const command = COMMANDS[pm];

  const handleCopy = () => {
    navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        background: 'var(--color-surface-card)',
        border: '1px solid var(--color-hairline)',
        borderRadius: 'var(--rounded-md)',
        padding: '4px',
        boxShadow: 'none',
        maxWidth: '100%',
        flexWrap: 'wrap',
        gap: '6px',
      }}
    >
      {/* Package Manager Selector */}
      <div style={{ display: 'flex', gap: '2px', background: 'var(--color-canvas-soft-2)', padding: '2px', borderRadius: 'var(--rounded-sm)' }}>
        {(['npm', 'pnpm', 'yarn', 'npx'] as const).map(p => (
          <button
            key={p}
            type="button"
            onClick={() => setPm(p)}
            style={{
              background: pm === p ? 'var(--color-surface-card)' : 'transparent',
              color: pm === p ? 'var(--color-ink)' : 'var(--color-muted)',
              border: pm === p ? '1px solid var(--color-hairline)' : '1px solid transparent',
              borderRadius: 'var(--rounded-xs)',
              padding: '4px 10px',
              fontSize: '12px',
              fontFamily: 'var(--font-mono)',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.12s ease',
            }}
          >
            {p}
          </button>
        ))}
      </div>

      {/* Code Text and Copy Action */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '6px 14px',
          fontFamily: 'var(--font-mono)',
          fontSize: '13px',
          color: 'var(--color-ink)',
        }}
      >
        <span style={{ color: 'var(--color-muted)', userSelect: 'none' }}>$</span>
        <span style={{ fontWeight: 500 }}>{command}</span>
      </div>

      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy installation command"
        style={{
          background: copied ? 'rgba(31, 138, 101, 0.12)' : 'var(--color-canvas-soft-2)',
          color: copied ? '#1f8a65' : 'var(--color-ink)',
          border: `1px solid ${copied ? 'rgba(31, 138, 101, 0.3)' : 'var(--color-hairline)'}`,
          borderRadius: 'var(--rounded-sm)',
          padding: '6px 12px',
          fontSize: '12px',
          fontFamily: 'var(--font-sans)',
          fontWeight: 500,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          transition: 'all 0.15s ease',
        }}
      >
        {copied ? (
          <>
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 8l3 3 7-6"/>
            </svg>
            <span>Copied</span>
          </>
        ) : (
          <>
            <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
            </svg>
            <span>Copy</span>
          </>
        )}
      </button>
    </div>
  );
}
