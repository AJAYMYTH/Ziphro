import { useState } from 'react';

interface EmptyDashboardProps {
  onOpenModal: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  onSeedTasks: () => void;
}

export default function EmptyDashboard({
  onOpenModal,
  onRefresh,
  refreshing,
  onSeedTasks
}: EmptyDashboardProps) {
  const [hoveredCard, setHoveredCard] = useState<number | null>(null);

  return (
    <div style={{
      maxWidth: '680px',
      margin: '40px auto',
      textAlign: 'center',
      padding: '40px 24px',
      background: 'var(--color-canvas)',
      border: '1px solid var(--color-hairline)',
      borderRadius: 'var(--rounded-lg)',
      boxShadow: 'var(--shadow-l4)',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* Background glow */}
      <div style={{
        position: 'absolute',
        top: '-150px',
        left: '50%',
        transform: 'translateX(-50%)',
        width: '300px',
        height: '300px',
        background: 'radial-gradient(circle, rgba(0,112,243,0.12) 0%, transparent 70%)',
        zIndex: 0,
        pointerEvents: 'none'
      }} />

      <div style={{ position: 'relative', zIndex: 1 }}>
        {/* Icon */}
        <div style={{
          width: '56px',
          height: '56px',
          borderRadius: '50%',
          background: 'var(--color-canvas-soft-2)',
          border: '1px solid var(--color-hairline)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 20px',
          fontSize: '24px',
        }}>
          ✦
        </div>

        {/* Title & Subtitle */}
        <h2 style={{
          fontSize: '22px',
          fontWeight: 600,
          color: 'var(--color-ink)',
          marginBottom: '8px',
          letterSpacing: '-0.5px'
        }}>
          Your encrypted workspace is ready
        </h2>
        <p style={{
          fontSize: '14px',
          color: 'var(--color-body)',
          marginBottom: '32px',
          lineHeight: '1.6',
          maxWidth: '480px',
          margin: '0 auto 32px'
        }}>
          All data is end-to-end encrypted locally before syncing. Choose how you want to start building your workspace.
        </p>

        {/* Action Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '16px',
          marginBottom: '32px',
          textAlign: 'left'
        }}>
          {/* Action 1: Create Task */}
          <div
            onClick={onOpenModal}
            onMouseEnter={() => setHoveredCard(1)}
            onMouseLeave={() => setHoveredCard(null)}
            style={{
              padding: '20px',
              background: 'var(--color-canvas-soft)',
              border: `1px solid ${hoveredCard === 1 ? 'var(--color-hairline-strong)' : 'var(--color-hairline)'}`,
              borderRadius: 'var(--rounded-md)',
              cursor: 'pointer',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
              transform: hoveredCard === 1 ? 'translateY(-2px)' : 'none',
              boxShadow: hoveredCard === 1 ? 'var(--shadow-l2)' : 'none',
            }}
          >
            <div style={{ fontSize: '18px', marginBottom: '10px' }}>⚡</div>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '6px', color: 'var(--color-ink)' }}>Create Task</h3>
            <p style={{ fontSize: '12px', color: 'var(--color-mute)', lineHeight: '1.4' }}>Start fresh and add your first key objective.</p>
          </div>

          {/* Action 2: Sync Cloud */}
          <div
            onClick={onRefresh}
            onMouseEnter={() => setHoveredCard(2)}
            onMouseLeave={() => setHoveredCard(null)}
            style={{
              padding: '20px',
              background: 'var(--color-canvas-soft)',
              border: `1px solid ${hoveredCard === 2 ? 'var(--color-hairline-strong)' : 'var(--color-hairline)'}`,
              borderRadius: 'var(--rounded-md)',
              cursor: refreshing ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
              transform: hoveredCard === 2 ? 'translateY(-2px)' : 'none',
              boxShadow: hoveredCard === 2 ? 'var(--shadow-l2)' : 'none',
              opacity: refreshing ? 0.7 : 1,
            }}
          >
            <div style={{ fontSize: '18px', marginBottom: '10px' }}>
              <span style={{ display: 'inline-block', animation: refreshing ? 'spin 1s linear infinite' : 'none' }}>🔄</span>
            </div>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '6px', color: 'var(--color-ink)' }}>
              {refreshing ? 'Syncing...' : 'Sync Cloud'}
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--color-mute)', lineHeight: '1.4' }}>Retrieve previously synced tasks from Supabase.</p>
          </div>

          {/* Action 3: Sample Data */}
          <div
            onClick={onSeedTasks}
            onMouseEnter={() => setHoveredCard(3)}
            onMouseLeave={() => setHoveredCard(null)}
            style={{
              padding: '20px',
              background: 'var(--color-canvas-soft)',
              border: `1px solid ${hoveredCard === 3 ? 'var(--color-hairline-strong)' : 'var(--color-hairline)'}`,
              borderRadius: 'var(--rounded-md)',
              cursor: 'pointer',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
              transform: hoveredCard === 3 ? 'translateY(-2px)' : 'none',
              boxShadow: hoveredCard === 3 ? 'var(--shadow-l2)' : 'none',
            }}
          >
            <div style={{ fontSize: '18px', marginBottom: '10px' }}>📦</div>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '6px', color: 'var(--color-ink)' }}>Load Demo</h3>
            <p style={{ fontSize: '12px', color: 'var(--color-mute)', lineHeight: '1.4' }}>Seed sample tasks to see how Kanban board functions.</p>
          </div>
        </div>

        {/* Security / CLI reminder */}
        <div style={{
          borderTop: '1px solid var(--color-hairline)',
          paddingTop: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '24px',
          flexWrap: 'wrap',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--color-mute)' }}>
            <span>🔒</span> Client-side AES-256
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--color-mute)' }}>
            <span>💻</span> Fully compatible with CLI
          </div>
        </div>
      </div>
      
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
