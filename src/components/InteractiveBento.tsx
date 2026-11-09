import React, { useState } from 'react';

export default function InteractiveBento() {
  // Bento 1: Interactive TUI tasks
  const [selectedTask, setSelectedTask] = useState(0);
  const [tasks, setTasks] = useState([
    { id: 't-01', desc: 'Implement AES-256-GCM authenticated AAD binding', priority: 'HIGH', status: 'IN_PROG', color: '#f54e00' },
    { id: 't-02', desc: 'Deploy Model Context Protocol server over stdio', priority: 'HIGH', status: 'PENDING', color: '#f54e00' },
    { id: 't-03', desc: 'Add LWW-Element-Set CRDT deterministic vector clock', priority: 'MED', status: 'DONE', color: '#c0a8dd' },
  ]);

  const toggleTaskStatus = (index: number) => {
    setTasks(prev => prev.map((t, i) => {
      if (i !== index) return t;
      const nextStatus = t.status === 'PENDING' ? 'IN_PROG' : t.status === 'IN_PROG' ? 'DONE' : 'PENDING';
      return { ...t, status: nextStatus };
    }));
  };

  // Bento 3: Live CRDT sync simulator
  const [nodeAClock, setNodeAClock] = useState(3);
  const [nodeBClock, setNodeBClock] = useState(4);
  const [crdtMerged, setCrdtMerged] = useState(false);

  const simulateConcurrentWrite = () => {
    setNodeAClock(c => c + 1);
    setNodeBClock(c => c + 1);
    setCrdtMerged(false);
    setTimeout(() => setCrdtMerged(true), 600);
  };

  // Bento 4: MCP Tool Inspector
  const [selectedTool, setSelectedTool] = useState<'list' | 'add' | 'priorities'>('priorities');

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: '16px' }}>
      
      {/* ─── BENTO 1: Anti-Glitch Terminal Deck (Span 7) ────────────────────────── */}
      <div
        style={{
          gridColumn: 'span 7',
          background: 'var(--color-surface-card)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--rounded-lg)',
          padding: '28px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          minHeight: '340px',
        }}
        className="bento-col-7"
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>⌨️</span>
              <span className="caption-mono" style={{ color: 'var(--color-primary)' }}>Terminal Deck</span>
            </div>
            <span className="badge" style={{ fontSize: '11px' }}>Ink.js + Commander</span>
          </div>

          <h3 className="display-sm" style={{ color: 'var(--color-ink)', marginBottom: '8px' }}>
            Zero-latency TUI command center.
          </h3>
          <p className="body-sm" style={{ color: 'var(--color-body)', marginBottom: '20px', lineHeight: '1.6' }}>
            Engineered with anti-glitch terminal rendering, raw-mode TTY safety, and instant single-key shortcuts. Click any task to toggle status live:
          </p>

          {/* Interactive Simulated TUI List */}
          <div
            style={{
              background: '#181816',
              border: '1px solid #2e2c26',
              borderRadius: 'var(--rounded-md)',
              padding: '12px 14px',
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
            }}
          >
            {tasks.map((t, idx) => (
              <div
                key={t.id}
                onClick={() => {
                  setSelectedTask(idx);
                  toggleTaskStatus(idx);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 8px',
                  borderRadius: '4px',
                  background: selectedTask === idx ? 'rgba(245, 78, 0, 0.15)' : 'transparent',
                  color: selectedTask === idx ? '#ffffff' : 'rgba(255,255,255,0.7)',
                  cursor: 'pointer',
                  transition: 'background 0.15s ease',
                  marginBottom: '2px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
                  <span style={{ color: selectedTask === idx ? '#f54e00' : 'rgba(255,255,255,0.3)' }}>
                    {selectedTask === idx ? '▸' : ' '}
                  </span>
                  <span style={{ color: t.status === 'DONE' ? '#50e3c2' : 'rgba(255,255,255,0.4)' }}>
                    {t.status === 'DONE' ? '[✓]' : t.status === 'IN_PROG' ? '[~]' : '[ ]'}
                  </span>
                  <span style={{ textDecoration: t.status === 'DONE' ? 'line-through' : 'none', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                    {t.desc}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, marginLeft: '8px' }}>
                  <span style={{ color: t.color, fontSize: '10px' }}>[{t.priority}]</span>
                  <span
                    style={{
                      fontSize: '10px',
                      padding: '1px 6px',
                      borderRadius: '3px',
                      background: t.status === 'DONE' ? 'rgba(80,227,194,0.15)' : t.status === 'IN_PROG' ? 'rgba(245,78,0,0.15)' : 'rgba(255,255,255,0.08)',
                      color: t.status === 'DONE' ? '#50e3c2' : t.status === 'IN_PROG' ? '#f54e00' : 'rgba(255,255,255,0.5)',
                    }}
                  >
                    {t.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', marginTop: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="caption-mono" style={{ color: 'var(--color-muted)', fontSize: '10px' }}>
            Click tasks to toggle status · Hotkeys: <kbd>[↑/↓]</kbd> Move · <kbd>[Space]</kbd> Cycle · <kbd>[a]</kbd> Add · <kbd>[/]</kbd> Filter
          </span>
        </div>
      </div>

      {/* ─── BENTO 2: Cryptographic Security Shield (Span 5) ───────────────────── */}
      <div
        style={{
          gridColumn: 'span 5',
          background: '#181816',
          border: '1px solid #2e2c26',
          borderRadius: 'var(--rounded-lg)',
          padding: '28px',
          color: '#f7f7f4',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
        className="bento-col-5"
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>🛡️</span>
              <span className="caption-mono" style={{ color: '#50e3c2' }}>Zero-Knowledge Vault</span>
            </div>
            <span className="badge" style={{ background: 'rgba(80, 227, 194, 0.1)', color: '#50e3c2', border: '1px solid rgba(80, 227, 194, 0.3)' }}>
              Audited 2026
            </span>
          </div>

          <h3 className="display-sm" style={{ color: '#ffffff', marginBottom: '8px' }}>
            Dual-key derivation hierarchy.
          </h3>
          <p className="body-sm" style={{ color: 'rgba(255,255,255,0.7)', marginBottom: '18px', lineHeight: '1.6' }}>
            Raw passwords never touch network packets. Your master key derives two independent subkeys:
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
            <div style={{ background: '#22211d', padding: '10px 12px', borderRadius: '6px', border: '1px solid #33312b' }}>
              <span style={{ color: '#dfa88f', fontWeight: 600 }}>PBKDF2-SHA256 (600,000 iter)</span>
              <div style={{ color: 'rgba(255,255,255,0.5)', marginTop: '2px' }}>Derives 32-byte master secret locally</div>
            </div>
            <div style={{ background: '#22211d', padding: '10px 12px', borderRadius: '6px', border: '1px solid #33312b' }}>
              <span style={{ color: '#9fc9a2', fontWeight: 600 }}>Subkey 1: authSecret (HKDF)</span>
              <div style={{ color: 'rgba(255,255,255,0.5)', marginTop: '2px' }}>Used exclusively for cloud authentication</div>
            </div>
            <div style={{ background: '#22211d', padding: '10px 12px', borderRadius: '6px', border: '1px solid #33312b' }}>
              <span style={{ color: '#c0a8dd', fontWeight: 600 }}>Subkey 2: encKey (HKDF)</span>
              <div style={{ color: 'rgba(255,255,255,0.5)', marginTop: '2px' }}>Never leaves browser/terminal for AES-256-GCM</div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: '16px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#50e3c2' }}>
          <span>✓</span>
          <span>Tamper-proof AAD envelope binding verified</span>
        </div>
      </div>

      {/* ─── BENTO 3: Deterministic CRDT Sync Engine (Span 4) ──────────────────── */}
      <div
        style={{
          gridColumn: 'span 4',
          background: 'var(--color-surface-card)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--rounded-lg)',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
        className="bento-col-4"
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <span style={{ fontSize: '18px' }}>⚡</span>
            <span className="caption-mono" style={{ color: 'var(--color-primary)' }}>CRDT Engine</span>
          </div>
          <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--color-ink)', marginBottom: '8px', letterSpacing: '-0.3px' }}>
            Deterministic LWW Merge
          </h3>
          <p className="body-sm" style={{ color: 'var(--color-body)', marginBottom: '16px', lineHeight: '1.5' }}>
            Vector clocks track device revisions. Offline CLI edits merge seamlessly with the web dashboard without overwriting data:
          </p>

          <div style={{ background: 'var(--color-canvas-soft)', border: '1px solid var(--color-hairline)', borderRadius: '6px', padding: '12px', fontFamily: 'var(--font-mono)', fontSize: '11px', marginBottom: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ color: 'var(--color-muted)' }}>Node A (CLI):</span>
              <span style={{ fontWeight: 600, color: 'var(--color-ink)' }}>clk: {nodeAClock}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ color: 'var(--color-muted)' }}>Node B (Web):</span>
              <span style={{ fontWeight: 600, color: 'var(--color-ink)' }}>clk: {nodeBClock}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--color-hairline)', paddingTop: '6px' }}>
              <span style={{ color: 'var(--color-primary)' }}>CRDT Resolution:</span>
              <span style={{ fontWeight: 600, color: '#1f8a65' }}>{crdtMerged ? '✓ Converged' : 'Auto-merging...'}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={simulateConcurrentWrite}
          className="btn-secondary"
          style={{ width: '100%', height: '34px', fontSize: '12px', justifyContent: 'center' }}
        >
          Simulate Concurrent Write
        </button>
      </div>

      {/* ─── BENTO 4: Native Model Context Protocol (Span 4) ──────────────────── */}
      <div
        style={{
          gridColumn: 'span 4',
          background: 'var(--color-surface-card)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--rounded-lg)',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
        className="bento-col-4"
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <span style={{ fontSize: '18px' }}>🤖</span>
            <span className="caption-mono" style={{ color: 'var(--color-primary)' }}>AI-Native MCP</span>
          </div>
          <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--color-ink)', marginBottom: '8px', letterSpacing: '-0.3px' }}>
            Agents on your tasks
          </h3>
          <p className="body-sm" style={{ color: 'var(--color-body)', marginBottom: '16px', lineHeight: '1.5' }}>
            Exposes 5 native tools over stdio to Claude, Cursor, and Windsurf without giving them your encryption keys:
          </p>

          <div style={{ display: 'flex', gap: '6px', marginBottom: '12px', flexWrap: 'wrap' }}>
            {(['priorities', 'list', 'add'] as const).map(tool => (
              <button
                key={tool}
                type="button"
                onClick={() => setSelectedTool(tool)}
                style={{
                  background: selectedTool === tool ? 'var(--color-ink)' : 'var(--color-canvas-soft)',
                  color: selectedTool === tool ? '#ffffff' : 'var(--color-body)',
                  border: '1px solid var(--color-hairline)',
                  borderRadius: '4px',
                  padding: '3px 8px',
                  fontSize: '11px',
                  fontFamily: 'var(--font-mono)',
                  cursor: 'pointer',
                }}
              >
                {tool === 'priorities' ? 'suggest_priorities' : tool === 'list' ? 'list_tasks' : 'add_task'}
              </button>
            ))}
          </div>

          <div style={{ background: '#181816', border: '1px solid #2e2c26', borderRadius: '6px', padding: '10px 12px', fontFamily: 'var(--font-mono)', fontSize: '11px', color: '#50e3c2' }}>
            {selectedTool === 'priorities' && (
              <span>{"// LLM scans backlog & balances workload"}{'\n'}{"mcp.call('suggest_priorities')"}</span>
            )}
            {selectedTool === 'list' && (
              <span>{"// Filters tasks without plaintext leaks"}{'\n'}{"mcp.call('list_tasks', { priority: 'high' })"}</span>
            )}
            {selectedTool === 'add' && (
              <span>{"// Autonomous agent commits new subtask"}{'\n'}{"mcp.call('add_task', { title: 'Write unit tests' })"}</span>
            )}
          </div>
        </div>

        <a
          href="/mcp"
          className="btn-secondary"
          style={{ width: '100%', height: '34px', fontSize: '12px', justifyContent: 'center', marginTop: '16px' }}
        >
          View MCP Protocol Guide →
        </a>
      </div>

      {/* ─── BENTO 5: Pluggable Storage & Zero Telemetry (Span 4) ──────────────── */}
      <div
        style={{
          gridColumn: 'span 4',
          background: 'var(--color-surface-card)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--rounded-lg)',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
        className="bento-col-4"
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <span style={{ fontSize: '18px' }}>☁️</span>
            <span className="caption-mono" style={{ color: 'var(--color-primary)' }}>Pluggable Storage</span>
          </div>
          <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--color-ink)', marginBottom: '8px', letterSpacing: '-0.3px' }}>
            Your keys. Your storage.
          </h3>
          <p className="body-sm" style={{ color: 'var(--color-body)', marginBottom: '16px', lineHeight: '1.5' }}>
            Store encrypted blobs wherever you prefer. Seamlessly plug in external providers:
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px', color: 'var(--color-ink)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--color-canvas-soft)', padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--color-hairline)' }}>
              <span>📁</span>
              <span><strong>Google Drive:</strong> Isolated appDataFolder scope</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--color-canvas-soft)', padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--color-hairline)' }}>
              <span>🗄️</span>
              <span><strong>S3 / Cloudflare R2:</strong> Object-level ciphertext</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--color-canvas-soft)', padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--color-hairline)' }}>
              <span>⚡</span>
              <span><strong>Supabase Cloud:</strong> Strict PostgreSQL RLS</span>
            </div>
          </div>
        </div>

        <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--color-hairline)', display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--color-muted)' }}>
          <span>Zero behavioral analytics</span>
          <span style={{ color: '#1f8a65', fontWeight: 600 }}>Zero Plaintext</span>
        </div>
      </div>

    </div>
  );
}
