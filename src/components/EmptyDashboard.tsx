import { useState } from 'react';
import { LoadingDevSlot } from './ui/LoadingDevSlot';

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
  onSeedTasks,
}: EmptyDashboardProps) {
  const [hoveredCard, setHoveredCard] = useState<number | null>(null);

  return (
    <div
      style={{
        maxWidth: '680px',
        margin: '40px auto',
        textAlign: 'center',
        padding: '48px 32px',
        background: 'var(--color-surface-card)',
        border: '1px solid var(--color-hairline)',
        borderRadius: 'var(--rounded-lg)',
        boxShadow: 'none',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div style={{ position: 'relative', zIndex: 1 }}>
        {/* Icon */}
        <div
          style={{
            width: '52px',
            height: '52px',
            borderRadius: '50%',
            background: 'var(--color-canvas-soft-2)',
            border: '1px solid var(--color-hairline)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px',
            fontSize: '22px',
            color: 'var(--color-primary)',
          }}
        >
          ✦
        </div>

        {/* Title & Subtitle */}
        <h2
          className="display-sm"
          style={{
            color: 'var(--color-ink)',
            marginBottom: '8px',
          }}
        >
          Your encrypted workspace is ready
        </h2>
        <p
          className="body-md"
          style={{
            color: 'var(--color-body)',
            maxWidth: '480px',
            margin: '0 auto 36px',
            lineHeight: 1.5,
          }}
        >
          All data is end-to-end encrypted locally before syncing. Choose how you want to start building your workspace.
        </p>

        {/* Action Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '16px',
            marginBottom: '36px',
            textAlign: 'left',
          }}
        >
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
              transition: 'all 0.15s ease',
              boxShadow: 'none',
            }}
          >
            <div style={{ fontSize: '18px', marginBottom: '10px' }}>⚡</div>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '6px', color: 'var(--color-ink)' }}>
              Create Task
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--color-muted)', lineHeight: '1.4' }}>
              Start fresh and add your first key objective.
            </p>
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
              transition: 'all 0.15s ease',
              boxShadow: 'none',
              opacity: refreshing ? 0.7 : 1,
            }}
          >
            <div style={{ marginBottom: '10px', height: '22px', display: 'flex', alignItems: 'center' }}>
              <LoadingDevSlot
                variant="atom"
                size={18}
                color={refreshing ? '#f54e00' : 'var(--color-ink)'}
                duration={1200}
              />
            </div>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '6px', color: 'var(--color-ink)' }}>
              {refreshing ? 'Syncing…' : 'Sync Cloud'}
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--color-muted)', lineHeight: '1.4' }}>
              Retrieve previously synced tasks from Supabase.
            </p>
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
              transition: 'all 0.15s ease',
              boxShadow: 'none',
            }}
          >
            <div style={{ fontSize: '18px', marginBottom: '10px' }}>📦</div>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '6px', color: 'var(--color-ink)' }}>
              Load Demo
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--color-muted)', lineHeight: '1.4' }}>
              Seed sample tasks to see how Kanban board functions.
            </p>
          </div>
        </div>

        {/* Security / CLI reminder */}
        <div
          style={{
            borderTop: '1px solid var(--color-hairline)',
            paddingTop: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '24px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--color-muted)' }}>
            <span>🔒</span> Client-side AES-256
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--color-muted)' }}>
            <span>💻</span> Fully compatible with CLI
          </div>
        </div>
      </div>
    </div>
  );
}
