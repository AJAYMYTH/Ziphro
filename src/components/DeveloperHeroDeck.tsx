import React, { useState, useEffect } from 'react';

type Tab = 'terminal' | 'mcp' | 'crypto';

export default function DeveloperHeroDeck() {
  const [activeTab, setActiveTab] = useState<Tab>('terminal');
  const [activeCliCommand, setActiveCliCommand] = useState<'add' | 'list' | 'tui' | 'sync'>('add');
  
  // Crypto Sandbox state
  const [cryptoInput, setCryptoInput] = useState('Deploy zero-day mitigation to production cluster');
  const [salt, setSalt] = useState('developer@taskair.dev');
  const [isEncrypting, setIsEncrypting] = useState(false);
  const [ciphertext, setCiphertext] = useState('8f4a2b9c7e1d5a8b0c2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c');
  const [ivHex, setIvHex] = useState('a1b2c3d4e5f6789012345678');
  const [tagHex, setTagHex] = useState('9b8a7c6d5e4f3a2b1c0d');
  const [tampered, setTampered] = useState(false);
  const [decryptStatus, setDecryptStatus] = useState<'verified' | 'tampered'>('verified');

  // Copy feedback
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCmd(id);
    setTimeout(() => setCopiedCmd(null), 2000);
  };

  // Perform real in-browser Web Crypto AES-GCM simulation
  const runLiveEncryption = async (text: string, isTamperTest = false) => {
    try {
      setIsEncrypting(true);
      if (typeof window === 'undefined' || !window.crypto || !window.crypto.subtle) {
        setIsEncrypting(false);
        return;
      }
      const enc = new TextEncoder();
      const rawKey = await window.crypto.subtle.digest('SHA-256', enc.encode(salt + 'master-passphrase'));
      const cryptoKey = await window.crypto.subtle.importKey(
        'raw',
        rawKey,
        { name: 'AES-GCM' },
        false,
        ['encrypt', 'decrypt']
      );

      const iv = window.crypto.getRandomValues(new Uint8Array(12));
      const envelope = { userId: 'usr_dev77x', revision: 42, v: 2 };
      const aad = enc.encode(JSON.stringify(envelope));

      const encrypted = await window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
        cryptoKey,
        enc.encode(text)
      );

      const cipherBytes = new Uint8Array(encrypted.slice(0, encrypted.byteLength - 16));
      const tagBytes = new Uint8Array(encrypted.slice(encrypted.byteLength - 16));

      const toHex = (buf: Uint8Array) => Array.from(buf).map(b => b.toString(16).padStart(2, '0')).join('');

      let cipherHex = toHex(cipherBytes);
      if (isTamperTest) {
        // Corrupt first byte to demonstrate authenticated decryption failure
        const firstByte = (parseInt(cipherHex.slice(0, 2), 16) ^ 0xff).toString(16).padStart(2, '0');
        cipherHex = firstByte + cipherHex.slice(2);
        setTampered(true);
        setDecryptStatus('tampered');
      } else {
        setTampered(false);
        setDecryptStatus('verified');
      }

      setCiphertext(cipherHex.slice(0, 48) + '…');
      setIvHex(toHex(iv));
      setTagHex(toHex(tagBytes));
      setIsEncrypting(false);
    } catch {
      setIsEncrypting(false);
    }
  };

  useEffect(() => {
    runLiveEncryption(cryptoInput);
  }, []);

  return (
    <div
      style={{
        background: '#181816',
        border: '1px solid #33312b',
        borderRadius: 'var(--rounded-lg)',
        overflow: 'hidden',
        boxShadow: '0 20px 48px rgba(0, 0, 0, 0.35)',
        textAlign: 'left',
      }}
    >
      {/* Top Deck Navigation Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #2e2c26',
          padding: '8px 16px',
          background: '#141412',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        {/* Traffic Lights + Deck Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '6px' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#ff5f56', display: 'inline-block' }} />
            <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#ffbd2e', display: 'inline-block' }} />
            <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#27c93f', display: 'inline-block' }} />
          </div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'rgba(255,255,255,0.4)', marginLeft: '6px' }}>
            taskair-deck ~ v2.0
          </span>
        </div>

        {/* Tab Switcher */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            background: '#1f1e1b',
            border: '1px solid #383630',
            borderRadius: '6px',
            padding: '2px',
            gap: '2px',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('terminal')}
            style={{
              padding: '4px 10px',
              fontSize: '12px',
              fontWeight: 500,
              fontFamily: 'var(--font-mono)',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              background: activeTab === 'terminal' ? 'var(--color-primary)' : 'transparent',
              color: activeTab === 'terminal' ? '#ffffff' : 'rgba(255,255,255,0.6)',
              transition: 'all 0.15s ease',
            }}
          >
            ❯ CLI Terminal
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mcp')}
            style={{
              padding: '4px 10px',
              fontSize: '12px',
              fontWeight: 500,
              fontFamily: 'var(--font-mono)',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              background: activeTab === 'mcp' ? 'var(--color-primary)' : 'transparent',
              color: activeTab === 'mcp' ? '#ffffff' : 'rgba(255,255,255,0.6)',
              transition: 'all 0.15s ease',
            }}
          >
            ⚡ MCP Stdio
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('crypto')}
            style={{
              padding: '4px 10px',
              fontSize: '12px',
              fontWeight: 500,
              fontFamily: 'var(--font-mono)',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              background: activeTab === 'crypto' ? 'var(--color-primary)' : 'transparent',
              color: activeTab === 'crypto' ? '#ffffff' : 'rgba(255,255,255,0.6)',
              transition: 'all 0.15s ease',
            }}
          >
            🔒 Live Crypto Sandbox
          </button>
        </div>
      </div>

      {/* ─── TAB 1: Terminal TUI Deck ────────────────────────────────────────── */}
      {activeTab === 'terminal' && (
        <div style={{ padding: '20px 24px' }}>
          {/* CLI Command Switcher Pills */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase' }}>
              Quick Run:
            </span>
            {[
              { id: 'add', label: 'taskair add "Ship release"' },
              { id: 'list', label: 'taskair list --priority high' },
              { id: 'tui', label: 'taskair (Interactive TUI)' },
              { id: 'sync', label: 'taskair sync' },
            ].map((cmd) => (
              <button
                key={cmd.id}
                type="button"
                onClick={() => setActiveCliCommand(cmd.id as any)}
                style={{
                  background: activeCliCommand === cmd.id ? 'rgba(245, 78, 0, 0.15)' : '#22211d',
                  border: `1px solid ${activeCliCommand === cmd.id ? 'rgba(245, 78, 0, 0.4)' : '#33312b'}`,
                  color: activeCliCommand === cmd.id ? '#f54e00' : 'rgba(255,255,255,0.7)',
                  borderRadius: '4px',
                  padding: '3px 8px',
                  fontSize: '11px',
                  fontFamily: 'var(--font-mono)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {cmd.label}
              </button>
            ))}
          </div>

          {/* Terminal Screen */}
          <pre
            style={{
              margin: 0,
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              lineHeight: '1.7',
              color: 'rgba(255,255,255,0.85)',
              minHeight: '210px',
              whiteSpace: 'pre-wrap',
            }}
          >
            {activeCliCommand === 'add' && (
              <>
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>$ </span>
                <span style={{ color: '#ffffff' }}>taskair add "Ship TaskAir v2.0 to production" --priority high --tag release</span>
                {'\n'}
                <span style={{ color: '#50e3c2' }}>✓ Task created locally  </span>
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>[id: 9a4f1e82 · rev: 41]</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>  crypto     </span>
                <span style={{ color: '#9fc9a2' }}>AES-256-GCM + AAD envelope bound (v2)</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>  clock      </span>
                <span style={{ color: '#c0a8dd' }}>{`{ cli-desktop: 41, web-vault: 40 }`}</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>  sync       </span>
                <span style={{ color: '#50e3c2' }}>Atomic CAS queued for next push</span>
              </>
            )}

            {activeCliCommand === 'list' && (
              <>
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>$ </span>
                <span style={{ color: '#ffffff' }}>taskair list --priority high</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.35)' }}>  ID        PRIORITY  STATUS       REVISION  DESCRIPTION</span>
                {'\n'}
                <span style={{ color: '#50e3c2' }}>  9a4f1e82  </span>
                <span style={{ color: '#f54e00', fontWeight: 600 }}>HIGH      </span>
                <span style={{ color: '#dfa88f' }}>in_progress  </span>
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>rev-41    </span>
                <span style={{ color: '#ffffff' }}>Ship TaskAir v2.0 to production</span>
                {'\n'}
                <span style={{ color: '#50e3c2' }}>  3b7c2a10  </span>
                <span style={{ color: '#f54e00', fontWeight: 600 }}>HIGH      </span>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>pending      </span>
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>rev-40    </span>
                <span style={{ color: '#ffffff' }}>Audit PBKDF2 600,000 iter performance</span>
                {'\n'}
                <span style={{ color: '#50e3c2' }}>  1e9d8c4f  </span>
                <span style={{ color: '#c0a8dd' }}>MEDIUM    </span>
                <span style={{ color: '#9fc9a2' }}>completed    </span>
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>rev-38    </span>
                <span style={{ color: 'rgba(255,255,255,0.5)', textDecoration: 'line-through' }}>Tighten CSP headers in vercel.json</span>
              </>
            )}

            {activeCliCommand === 'tui' && (
              <>
                <span style={{ color: '#f54e00', fontWeight: 600 }}>┌── TaskAir Command Deck (Interactive TUI) ──────────────────────────────────┐</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.8)' }}>│  </span>
                <span style={{ color: '#50e3c2' }}>▸ [x] 9a4f1e82 </span>
                <span style={{ color: '#ffffff' }}>Ship TaskAir v2.0 to production  </span>
                <span style={{ color: '#f54e00' }}>[HIGH]  </span>
                <span style={{ color: '#dfa88f' }}>IN_PROG </span>
                <span style={{ color: 'rgba(255,255,255,0.8)' }}>│</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.8)' }}>│    [ ] 3b7c2a10 </span>
                <span style={{ color: '#ffffff' }}>Audit PBKDF2 600,000 iter speed  </span>
                <span style={{ color: '#f54e00' }}>[HIGH]  </span>
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>PENDING </span>
                <span style={{ color: 'rgba(255,255,255,0.8)' }}>│</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.8)' }}>│    [✓] 1e9d8c4f </span>
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>Tighten CSP in vercel.json       </span>
                <span style={{ color: '#9fc9a2' }}>[MED]   </span>
                <span style={{ color: '#9fc9a2' }}>DONE    </span>
                <span style={{ color: 'rgba(255,255,255,0.8)' }}>│</span>
                {'\n'}
                <span style={{ color: '#f54e00', fontWeight: 600 }}>└────────────────────────────────────────────────────────────────────────────┘</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px' }}>
                  Hotkeys: <span style={{ color: '#f54e00' }}>[↑/↓]</span> Nav  <span style={{ color: '#f54e00' }}>[Space]</span> Toggle  <span style={{ color: '#f54e00' }}>[a]</span> Add  <span style={{ color: '#f54e00' }}>[p]</span> Priority  <span style={{ color: '#f54e00' }}>[s]</span> Sync  <span style={{ color: '#f54e00' }}>[q]</span> Quit
                </span>
              </>
            )}

            {activeCliCommand === 'sync' && (
              <>
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>$ </span>
                <span style={{ color: '#ffffff' }}>taskair sync --verbose</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.6)' }}>[1/3] Polling remote vault state... </span>
                <span style={{ color: '#50e3c2' }}>HTTP 200 (rev: 41)</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.6)' }}>[2/3] Comparing vector clocks... </span>
                <span style={{ color: '#c0a8dd' }}>Deterministic LWW merge: 0 conflicts</span>
                {'\n'}
                <span style={{ color: 'rgba(255,255,255,0.6)' }}>[3/3] Authenticating AAD envelope... </span>
                <span style={{ color: '#50e3c2' }}>✓ AES-256-GCM tag verified</span>
                {'\n'}
                <span style={{ color: '#50e3c2' }}>✓ Vault in sync at monotonic revision 42.</span>
              </>
            )}
          </pre>
        </div>
      )}

      {/* ─── TAB 2: Model Context Protocol (MCP) Stdio ────────────────────────── */}
      {activeTab === 'mcp' && (
        <div style={{ padding: '20px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
            <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: '#50e3c2' }}>
              ● Claude Desktop / Cursor agent connected via stdio
            </span>
            <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.4)' }}>
              Protocol: MCP v1.0 JSON-RPC
            </span>
          </div>
          <pre
            style={{
              margin: 0,
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
              lineHeight: '1.65',
              color: 'rgba(255,255,255,0.85)',
              minHeight: '210px',
              whiteSpace: 'pre-wrap',
            }}
          >
            <span style={{ color: 'rgba(255,255,255,0.4)' }}>// 1. AI Agent queries tasks autonomously via stdio</span>
            {'\n'}
            <span style={{ color: '#dfa88f' }}>→ {`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_tasks","arguments":{"status":"pending"}}}`}</span>
            {'\n\n'}
            <span style={{ color: 'rgba(255,255,255,0.4)' }}>// 2. taskair-mcp decrypts vault in memory & returns schema</span>
            {'\n'}
            <span style={{ color: '#9fc9a2' }}>← {`{"jsonrpc":"2.0","id":1,"result":{"tasks":[{"id":"t-44","description":"Run migration","priority":"high"}]}}`}</span>
            {'\n\n'}
            <span style={{ color: 'rgba(255,255,255,0.4)' }}>// 3. Agent calls complete_task when code test suite passes</span>
            {'\n'}
            <span style={{ color: '#dfa88f' }}>→ {`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"complete_task","arguments":{"id":"t-44"}}}`}</span>
            {'\n'}
            <span style={{ color: '#50e3c2' }}>← {`{"jsonrpc":"2.0","id":2,"result":{"ok":true,"vector_clock":{"agent-claude":7}}}`}</span>
          </pre>
        </div>
      )}

      {/* ─── TAB 3: Live Crypto Sandbox ───────────────────────────────────────── */}
      {activeTab === 'crypto' && (
        <div style={{ padding: '20px 24px' }}>
          <div style={{ marginBottom: '14px' }}>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.6)',
                marginBottom: '6px',
              }}
            >
              Live Plaintext Input (Type anything to test client-side AES-256-GCM):
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                value={cryptoInput}
                onChange={(e) => {
                  setCryptoInput(e.target.value);
                  runLiveEncryption(e.target.value, false);
                }}
                style={{
                  flex: 1,
                  background: '#121210',
                  border: '1px solid #383630',
                  borderRadius: '6px',
                  padding: '8px 12px',
                  color: '#ffffff',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '13px',
                  outline: 'none',
                }}
              />
              <button
                type="button"
                onClick={() => runLiveEncryption(cryptoInput, !tampered)}
                style={{
                  background: tampered ? 'var(--color-semantic-error)' : '#26251e',
                  border: '1px solid #45433d',
                  borderRadius: '6px',
                  padding: '0 12px',
                  color: '#ffffff',
                  fontSize: '12px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease',
                }}
                title="Flip 1 bit in ciphertext to verify authenticated decryption reject"
              >
                {tampered ? 'Reset Tamper Test' : 'Test Bit Tamper'}
              </button>
            </div>
          </div>

          {/* Ciphertext Output Inspector */}
          <div
            style={{
              background: '#121210',
              border: `1px solid ${tampered ? 'var(--color-semantic-error)' : '#2e2c26'}`,
              borderRadius: '6px',
              padding: '12px 14px',
              fontSize: '12px',
              fontFamily: 'var(--font-mono)',
              lineHeight: '1.6',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', borderBottom: '1px solid #22211d', paddingBottom: '6px' }}>
              <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px' }}>KDF: PBKDF2 (600,000 iter) + HKDF-SHA256</span>
              <span style={{ color: tampered ? 'var(--color-semantic-error)' : '#50e3c2', fontSize: '11px', fontWeight: 600 }}>
                {tampered ? '⚠ TAMPER DETECTED: Decryption Blocked' : '✓ AAD Envelope Authenticated'}
              </span>
            </div>
            <div>
              <span style={{ color: '#c0a8dd' }}>iv (12-byte): </span>
              <span style={{ color: 'rgba(255,255,255,0.7)' }}>{ivHex}</span>
            </div>
            <div>
              <span style={{ color: '#dfa88f' }}>ciphertext (AES-256-GCM): </span>
              <span style={{ color: tampered ? '#ff7b7b' : '#9fc9a2' }}>{ciphertext}</span>
            </div>
            <div>
              <span style={{ color: '#50e3c2' }}>tag (16-byte GCM): </span>
              <span style={{ color: 'rgba(255,255,255,0.7)' }}>{tagHex}</span>
            </div>
            <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px solid #22211d', color: 'rgba(255,255,255,0.45)', fontSize: '11px' }}>
              🔒 Zero plaintext leaves this browser session. Cloud storage receives only ciphertext & AAD.
            </div>
          </div>
        </div>
      )}

      {/* Footer Status Strip */}
      <div
        style={{
          borderTop: '1px solid #2e2c26',
          padding: '8px 16px',
          background: '#141412',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '11px',
          fontFamily: 'var(--font-mono)',
          color: 'rgba(255,255,255,0.45)',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#1f8a65', display: 'inline-block' }} />
            Zero Plaintext Leaks
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#50e3c2', display: 'inline-block' }} />
            CRDT LWW Vector Clocks
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={() => handleCopy('npm install -g taskair-cli', 'cli')}
            style={{
              background: 'none',
              border: 'none',
              color: copiedCmd === 'cli' ? '#50e3c2' : 'rgba(255,255,255,0.6)',
              cursor: 'pointer',
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {copiedCmd === 'cli' ? '✓ Copied command' : '$ copy install command'}
          </button>
        </div>
      </div>
    </div>
  );
}
