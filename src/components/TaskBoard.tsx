import { useState, useEffect } from 'react';
import type { Task, TaskStatus } from '../lib/types';
import TaskCard from './TaskCard';



// ─── Column definitions ─────────────────────────────────────────────────────────

const COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'pending', label: 'Backlog' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Done' },
];

// ─── Kanban column ──────────────────────────────────────────────────────────────

function Column({
  id, label, tasks, onTaskClick, onDrop,
}: {
  id: TaskStatus; label: string; tasks: Task[];
  onTaskClick: (t: Task) => void; onDrop: (taskId: string, status: TaskStatus) => void;
}) {
  const [over, setOver] = useState(false);

  return (
    <div
      className={`kanban-col${over ? ' drag-over' : ''}`}
      style={{ flex: '1', minWidth: '260px', maxWidth: '340px', display: 'flex', flexDirection: 'column', gap: '0' }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const taskId = e.dataTransfer.getData('taskId');
        if (taskId) onDrop(taskId, id);
      }}
    >
      {/* Column header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: '12px', padding: '0 2px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-ink)' }}>{label}</span>
          <span style={{
            fontSize: '11px', fontWeight: 400,
            color: 'var(--color-mute)',
            background: 'var(--color-canvas-soft-2)',
            border: '1px solid var(--color-hairline)',
            borderRadius: '999px',
            padding: '0 7px', lineHeight: '18px',
          }}>
            {tasks.length}
          </span>
        </div>
        <div style={{
          width: '7px', height: '7px', borderRadius: '50%',
          background: id === 'completed' ? '#0070f3' : id === 'in_progress' ? '#f5a623' : 'var(--color-hairline-strong)',
        }} />
      </div>

      {/* Hairline */}
      <div style={{ height: '1px', background: 'var(--color-hairline)', marginBottom: '12px' }} />

      {/* Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
        {tasks.length === 0 ? (
          <div style={{
            flex: 1, minHeight: '120px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: '1px dashed var(--color-hairline)', borderRadius: 'var(--rounded-md)',
            color: 'var(--color-mute)', fontSize: '13px',
          }}>
            {over ? 'Drop here' : 'No tasks'}
          </div>
        ) : tasks.map(task => (
          <div
            key={task.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('taskId', task.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
          >
            <TaskCard task={task} onClick={onTaskClick} />
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Board ─────────────────────────────────────────────────────────────────

interface TaskBoardProps {
  tasks?: Task[];
  onTasksChange?: (tasks: Task[]) => void;
  onOpenModal?: (task?: Task | null) => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  onOpenSearch?: () => void;
}

export default function TaskBoard({ tasks = [], onTasksChange = () => {}, onOpenModal, onRefresh, refreshing, onOpenSearch }: TaskBoardProps) {
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [filter, setFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        onOpenModal?.(null);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onOpenModal]);

  const handleDrop = (taskId: string, newStatus: TaskStatus) => {
    const nextTasks = tasks.map(t =>
      t.id === taskId ? {
        ...t, status: newStatus,
        updated_at: new Date().toISOString(),
        completed_at: newStatus === 'completed' ? new Date().toISOString() : t.completed_at,
      } : t
    );
    onTasksChange(nextTasks);
  };

  const visibleTasks = filter === 'all' ? tasks : tasks.filter(t => t.priority === filter);
  const tasksByCol = (col: TaskStatus) => visibleTasks.filter(t => t.status === col);

  const completedCount = tasks.filter(t => t.status === 'completed').length;
  const completionPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  return (
    <div>
      {/* ─── Header ──────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 600, letterSpacing: '-0.96px', color: 'var(--color-ink)', lineHeight: '32px', marginBottom: '4px' }}>
            Tasks
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--color-mute)' }}>
            {tasks.length} total · {completedCount} done · {completionPct}% complete
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Filter pills */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            {(['all', 'high', 'medium', 'low'] as const).map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                style={{
                  fontSize: '12px', fontWeight: 400, padding: '0 10px', height: '28px',
                  borderRadius: '999px',
                  border: `1px solid ${filter === f ? 'var(--color-ink)' : 'var(--color-hairline)'}`,
                  background: filter === f ? 'var(--color-primary)' : 'var(--color-canvas)',
                  color: filter === f ? '#fff' : 'var(--color-body)',
                  cursor: 'pointer', transition: 'all 0.15s',
                }}
              >
                {f}
              </button>
            ))}
          </div>

          {/* View toggle */}
          <div style={{ display: 'flex', border: '1px solid var(--color-hairline)', borderRadius: 'var(--rounded-sm)', overflow: 'hidden' }}>
            {(['kanban', 'list'] as const).map(v => (
              <button
                key={v}
                onClick={() => setView(v)}
                style={{
                  fontSize: '12px', padding: '0 12px', height: '28px',
                  border: 'none', cursor: 'pointer', transition: 'all 0.15s',
                  background: view === v ? 'var(--color-canvas-soft-2)' : 'var(--color-canvas)',
                  color: view === v ? 'var(--color-ink)' : 'var(--color-mute)',
                  fontWeight: view === v ? 500 : 400,
                }}
              >
                {v === 'kanban' ? 'Board' : 'List'}
              </button>
            ))}
          </div>

          {/* Search button */}
          {onOpenSearch && (
            <button
              onClick={onOpenSearch}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                background: 'var(--color-canvas)', color: 'var(--color-body)',
                fontSize: '13px', fontWeight: 500,
                padding: '0 10px', height: '28px',
                borderRadius: 'var(--rounded-sm)', border: '1px solid var(--color-hairline)', cursor: 'pointer',
                transition: 'opacity 0.15s',
              }}
            >
              <span>🔍</span>
              <span>Search</span>
              <kbd style={{
                fontSize: '9px', background: 'var(--color-canvas-soft-2)',
                padding: '1px 3px', borderRadius: '3px', border: '1px solid var(--color-hairline)', color: 'var(--color-mute)'
              }}>⌘K</kbd>
            </button>
          )}

          {/* Refresh button */}
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={refreshing}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                background: 'var(--color-canvas)', color: 'var(--color-body)',
                fontSize: '13px', fontWeight: 500,
                padding: '0 12px', height: '28px',
                borderRadius: 'var(--rounded-sm)', border: '1px solid var(--color-hairline)', cursor: 'pointer',
                transition: 'opacity 0.15s',
              }}
            >
              <svg 
                width="12" 
                height="12" 
                fill="none" 
                stroke="currentColor" 
                strokeWidth="1.5" 
                viewBox="0 0 16 16"
                style={refreshing ? { animation: 'spin 1s linear infinite' } : {}}
              >
                <path d="M13.6 2.4A7 7 0 1 0 15 8h-2A5 5 0 1 1 11.9 4H9v2h6V0h-2v2.4z"/>
              </svg>
              {refreshing ? 'Syncing...' : 'Sync Now'}
            </button>
          )}

          {/* New task CTA */}
          <button
            id="new-task-btn"
            onClick={() => onOpenModal?.(null)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              background: 'var(--color-primary)', color: '#fff',
              fontSize: '13px', fontWeight: 500,
              padding: '0 12px', height: '28px',
              borderRadius: 'var(--rounded-sm)', border: 'none', cursor: 'pointer',
              transition: 'opacity 0.15s',
            }}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M6 1v10M1 6h10"/>
            </svg>
            Add Task
            <kbd style={{
              fontSize: '10px', background: 'rgba(255,255,255,0.15)',
              padding: '1px 4px', borderRadius: '3px', letterSpacing: '0.02em',
            }}>⌘N</kbd>
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ height: '3px', background: 'var(--color-hairline)', borderRadius: '999px', overflow: 'hidden' }}>
          <div style={{
            height: '100%', width: `${completionPct}%`,
            background: 'linear-gradient(90deg, #007cf0, #00dfd8)',
            borderRadius: '999px', transition: 'width 0.5s ease',
          }} />
        </div>
      </div>

      {/* ─── Board / List Content ─── */}
      <div aria-live="polite" aria-atomic="false">
        {/* ─── Kanban View ─────────────────────────────────────────────────── */}
        {view === 'kanban' && (
          <div style={{ display: 'flex', gap: '16px', overflowX: 'auto', paddingBottom: '16px' }}>
            {COLUMNS.map(col => (
              <Column
                key={col.id}
                id={col.id}
                label={col.label}
                tasks={tasksByCol(col.id)}
                onTaskClick={(t) => onOpenModal?.(t)}
                onDrop={handleDrop}
              />
            ))}
          </div>
        )}

        {/* ─── List View ───────────────────────────────────────────────────── */}
        {view === 'list' && (
          <div style={{
            background: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: 'var(--rounded-lg)',
            overflow: 'hidden',
            boxShadow: 'var(--shadow-l2)',
          }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Due</th>
                  <th>Tags</th>
                  <th>ID</th>
                </tr>
              </thead>
              <tbody>
                {visibleTasks.map(task => {
                  const overdue = task.due_date && task.status !== 'completed' && new Date(task.due_date) < new Date();
                  return (
                    <tr
                      key={task.id}
                      onClick={() => onOpenModal?.(task)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{
                        maxWidth: '300px',
                        textDecoration: task.status === 'completed' ? 'line-through' : 'none',
                        color: task.status === 'completed' ? 'var(--color-mute)' : 'var(--color-ink)',
                      }}>
                        {task.description}
                      </td>
                      <td>
                        <span className={`status-dot ${task.priority === 'high' ? 'priority-tag-high' : task.priority === 'medium' ? 'priority-tag-medium' : 'priority-tag-low'}`}>
                          {task.priority}
                        </span>
                      </td>
                      <td>
                        <span className={`status-dot ${task.status === 'completed' ? 'status-completed' : task.status === 'in_progress' ? 'status-in-progress' : 'status-pending'}`}>
                          {task.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: overdue ? 'var(--color-error)' : 'var(--color-mute)' }}>
                        {task.due_date ? new Date(task.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
                      </td>
                      <td>
                        {task.tags.slice(0, 2).map(t => (
                          <span key={t} style={{ fontSize: '11px', padding: '1px 6px', borderRadius: '999px', background: 'var(--color-canvas-soft-2)', color: 'var(--color-mute)', border: '1px solid var(--color-hairline)', marginRight: '4px' }}>
                            {t}
                          </span>
                        ))}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--color-mute)' }}>
                        {task.id.slice(0, 8)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
