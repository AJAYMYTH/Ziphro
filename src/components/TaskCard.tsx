import type { Task, Priority, TaskStatus } from '../lib/types';

interface TaskCardProps {
  task: Task;
  onClick?: (task: Task) => void;
  isDragging?: boolean;
}

function priorityTagClass(p: Priority): string {
  return { high: 'priority-tag-high', medium: 'priority-tag-medium', low: 'priority-tag-low' }[p];
}

function isOverdue(task: Task): boolean {
  if (!task.due_date || task.status === 'completed') return false;
  return new Date(task.due_date) < new Date();
}

function formatDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function TaskCard({ task, onClick, isDragging }: TaskCardProps) {
  const overdue = isOverdue(task);
  const done = task.status === 'completed';

  return (
    <div
      onClick={() => onClick?.(task)}
      style={{
        background: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
        borderRadius: 'var(--rounded-md)',
        padding: '12px',
        cursor: 'pointer',
        userSelect: 'none',
        boxShadow: isDragging
          ? 'var(--shadow-l5)'
          : 'var(--shadow-l2)',
        transform: isDragging ? 'rotate(1.5deg) scale(1.02)' : 'none',
        transition: 'box-shadow 0.15s ease, border-color 0.15s ease, transform 0.1s ease',
        opacity: done ? 0.65 : 1,
      }}
      onMouseEnter={(e) => {
        if (!isDragging) (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--color-hairline-strong)';
      }}
      onMouseLeave={(e) => {
        if (!isDragging) (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--color-hairline)';
      }}
    >
      {/* Description */}
      <p style={{
        fontSize: '13px',
        fontWeight: 400,
        lineHeight: '18px',
        color: 'var(--color-ink)',
        marginBottom: '10px',
        textDecoration: done ? 'line-through' : 'none',
      }}>
        {task.description}
      </p>

      {/* Tags row */}
      {task.tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '10px' }}>
          {task.tags.slice(0, 3).map(tag => (
            <span key={tag} style={{
              fontSize: '11px',
              padding: '2px 7px',
              borderRadius: '999px',
              background: 'var(--color-canvas-soft-2)',
              color: 'var(--color-mute)',
              border: '1px solid var(--color-hairline)',
            }}>
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Footer row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        {/* Priority badge */}
        <span className={`status-dot ${priorityTagClass(task.priority)}`} style={{ fontSize: '11px', padding: '1px 6px' }}>
          {task.priority}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Due date */}
          {task.due_date && (
            <span style={{
              fontSize: '11px',
              color: overdue ? 'var(--color-error)' : 'var(--color-mute)',
              fontFamily: 'var(--font-mono)',
            }}>
              {overdue ? '⚠ ' : ''}{formatDate(task.due_date)}
            </span>
          )}
          {/* ID */}
          <span style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--color-hairline-strong)',
          }}>
            #{task.id.slice(0, 6)}
          </span>
        </div>
      </div>
    </div>
  );
}
