import React, { useState } from 'react';
import type { Task, Priority } from '../lib/types';

interface TaskCardProps {
  task: Task;
  onClick?: (task: Task) => void;
  onToggleComplete?: (task: Task) => void;
  onDelete?: (taskId: string) => void;
  isDragging?: boolean;
}

/**
 * Maps task priority to signature Cursor AI-timeline pastel pills:
 * - High -> timeline-thinking (Peach #dfa88f)
 * - Medium -> timeline-edit (Lavender #c0a8dd)
 * - Low -> timeline-read (Pastel Blue #9fbbe0)
 */
function priorityTimelinePill(p: Priority): { label: string; className: string } {
  switch (p) {
    case 'high':
      return {
        label: 'HIGH',
        className: 'timeline-pill-thinking',
      };
    case 'medium':
      return {
        label: 'MED',
        className: 'timeline-pill-edit',
      };
    case 'low':
    default:
      return {
        label: 'LOW',
        className: 'timeline-pill-read',
      };
  }
}

function isOverdue(task: Task): boolean {
  if (!task.due_date || task.status === 'completed') return false;
  try {
    return new Date(task.due_date).getTime() < Date.now();
  } catch {
    return false;
  }
}

function formatDate(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export default function TaskCard({
  task,
  onClick,
  onToggleComplete,
  onDelete,
  isDragging,
}: TaskCardProps) {
  const [hovered, setHovered] = useState(false);
  const overdue = isOverdue(task);
  const done = task.status === 'completed';
  const pill = priorityTimelinePill(task.priority);

  return (
    <div
      onClick={() => onClick?.(task)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="transitions-dev-card"
      style={{
        background: 'var(--color-surface-card)',
        border: `1px solid ${hovered ? 'var(--color-hairline-strong)' : 'var(--color-hairline)'}`,
        borderRadius: 'var(--rounded-lg)',
        padding: '14px 16px',
        cursor: 'pointer',
        userSelect: 'none',
        position: 'relative',
        boxShadow: 'none',
        transform: isDragging ? 'scale(1.02)' : 'none',
        opacity: done ? 0.65 : 1,
        transition: 'border-color 0.15s ease, background 0.15s ease',
      }}
    >
      {/* Top Header / Description Row */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '8px' }}>
        {/* Quick Checkbox Circle Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleComplete?.(task);
          }}
          title={done ? 'Mark as incomplete' : 'Mark as completed'}
          style={{
            marginTop: '2px',
            width: '18px',
            height: '18px',
            borderRadius: '50%',
            border: done
              ? '1.5px solid var(--color-semantic-success)'
              : '1.5px solid var(--color-hairline-strong)',
            background: done ? 'var(--color-semantic-success)' : 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0,
            flexShrink: 0,
            transition: 'all 0.15s ease',
          }}
        >
          {done && (
            <svg width="10" height="8" viewBox="0 0 10 8" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M1 4L3.5 6.5L9 1" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>

        {/* Task Description Text */}
        <p
          style={{
            flex: 1,
            fontSize: '14px',
            fontWeight: 400,
            lineHeight: '20px',
            color: done ? 'var(--color-muted)' : 'var(--color-ink)',
            textDecoration: done ? 'line-through' : 'none',
            wordBreak: 'break-word',
          }}
        >
          {task.description}
        </p>

        {/* Hover Delete Action Button */}
        {hovered && onDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(task.id);
            }}
            title="Delete task"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--color-muted)',
              cursor: 'pointer',
              padding: '2px',
              fontSize: '12px',
              lineHeight: 1,
              borderRadius: '4px',
              transition: 'color 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--color-semantic-error)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-muted)')}
          >
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M2 4h12M5 4V2a1 1 0 011-1h4a1 1 0 011 1v2M6 7v5M10 7v5M3 4l1 10a1 1 0 001 1h6a1 1 0 001-1l1-10" />
            </svg>
          </button>
        )}
      </div>

      {/* Tags row */}
      {task.tags && task.tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '10px', paddingLeft: '28px' }}>
          {task.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              style={{
                fontSize: '11px',
                fontFamily: 'var(--font-sans)',
                fontWeight: 500,
                padding: '2px 8px',
                borderRadius: 'var(--rounded-pill)',
                background: 'var(--color-canvas-soft-2)',
                color: 'var(--color-body)',
                border: '1px solid var(--color-hairline)',
              }}
            >
              #{tag}
            </span>
          ))}
          {task.tags.length > 3 && (
            <span style={{ fontSize: '11px', color: 'var(--color-muted)', alignSelf: 'center' }}>
              +{task.tags.length - 3}
            </span>
          )}
        </div>
      )}

      {/* Footer row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          paddingLeft: '28px',
          paddingTop: '2px',
        }}
      >
        {/* Signature AI Timeline Pastel Pill for Priority */}
        <span className={pill.className}>
          {pill.label}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Due date badge in JetBrains Mono */}
          {task.due_date && (
            <span
              style={{
                fontSize: '11px',
                fontWeight: overdue ? 600 : 400,
                color: overdue ? 'var(--color-semantic-error)' : 'var(--color-muted)',
                fontFamily: 'var(--font-mono)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              {overdue ? '⚠ ' : '📅 '}{formatDate(task.due_date)}
            </span>
          )}

          {/* Short ID in JetBrains Mono */}
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--color-muted-soft)',
            }}
          >
            #{task.id.slice(0, 6)}
          </span>
        </div>
      </div>
    </div>
  );
}
