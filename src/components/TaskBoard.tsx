import { useState, useEffect } from 'react';
import type { Task, TaskStatus, Priority } from '../lib/types';
import TaskCard from './TaskCard';
import { LoadingDevSlot } from './ui/LoadingDevSlot';

// ─── Column definitions with Cursor Design System signature pastels ────────────

const COLUMNS: { id: TaskStatus; label: string; dotColor: string }[] = [
  { id: 'pending', label: 'Backlog', dotColor: 'var(--color-hairline-strong)' },
  { id: 'in_progress', label: 'In Progress', dotColor: 'var(--color-timeline-edit)' },
  { id: 'completed', label: 'Done', dotColor: 'var(--color-timeline-grep)' },
];

// ─── Kanban column ──────────────────────────────────────────────────────────────

function Column({
  id,
  label,
  dotColor,
  tasks,
  onTaskClick,
  onToggleComplete,
  onDelete,
  onDrop,
  onQuickAdd,
}: {
  id: TaskStatus;
  label: string;
  dotColor: string;
  tasks: Task[];
  onTaskClick: (t: Task) => void;
  onToggleComplete?: (t: Task) => void;
  onDelete?: (taskId: string) => void;
  onDrop: (taskId: string, status: TaskStatus) => void;
  onQuickAdd?: (status: TaskStatus) => void;
}) {
  const [over, setOver] = useState(false);

  return (
    <div
      className={`kanban-col${over ? ' drag-over' : ''} transitions-dev-column`}
      style={{
        flex: '1',
        minWidth: '280px',
        maxWidth: '380px',
        display: 'flex',
        flexDirection: 'column',
        background: over ? 'var(--color-canvas-soft-2)' : 'var(--color-surface-card)',
        border: `1px solid ${over ? 'var(--color-hairline-strong)' : 'var(--color-hairline)'}`,
        borderRadius: 'var(--rounded-lg)',
        padding: '16px',
        boxShadow: 'none',
        transition: 'border-color 0.15s ease, background 0.15s ease',
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const taskId = e.dataTransfer.getData('taskId');
        if (taskId) onDrop(taskId, id);
      }}
    >
      {/* Column header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: dotColor,
            }}
          />
          <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-ink)' }}>{label}</span>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--color-muted)',
              background: 'var(--color-canvas-soft-2)',
              border: '1px solid var(--color-hairline)',
              borderRadius: 'var(--rounded-pill)',
              padding: '2px 8px',
              lineHeight: '14px',
            }}
          >
            {tasks.length}
          </span>
        </div>

        {onQuickAdd && (
          <button
            type="button"
            onClick={() => onQuickAdd(id)}
            title={`Add task to ${label}`}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--color-muted)',
              cursor: 'pointer',
              fontSize: '18px',
              lineHeight: 1,
              padding: '2px 6px',
              borderRadius: 'var(--rounded-xs)',
              transition: 'color 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--color-ink)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-muted)')}
          >
            +
          </button>
        )}
      </div>

      {/* Hairline divider */}
      <div style={{ height: '1px', background: 'var(--color-hairline)', marginBottom: '14px' }} />

      {/* Cards container */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, minHeight: '160px' }}>
        {tasks.length === 0 ? (
          <div
            style={{
              flex: 1,
              minHeight: '140px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px dashed var(--color-hairline)',
              borderRadius: 'var(--rounded-md)',
              color: 'var(--color-muted)',
              fontSize: '13px',
              padding: '16px',
              textAlign: 'center',
              gap: '6px',
              background: 'var(--color-canvas-soft)',
            }}
          >
            <span>{over ? 'Drop task here' : 'No tasks in this column'}</span>
            {onQuickAdd && !over && (
              <button
                type="button"
                onClick={() => onQuickAdd(id)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--color-primary)',
                  fontSize: '12px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: 0,
                  textDecoration: 'none',
                }}
              >
                + Create task
              </button>
            )}
          </div>
        ) : (
          tasks.map((task) => (
            <div
              key={task.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('taskId', task.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
            >
              <TaskCard
                task={task}
                onClick={onTaskClick}
                onToggleComplete={onToggleComplete}
                onDelete={onDelete}
              />
            </div>
          ))
        )}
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
  onTriggerToast?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export default function TaskBoard({
  tasks = [],
  onTasksChange = () => {},
  onOpenModal,
  onRefresh,
  refreshing,
  onOpenSearch,
  onTriggerToast,
}: TaskBoardProps) {
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [filter, setFilter] = useState<'all' | 'high' | 'medium' | 'low' | 'overdue'>('all');

  // Shortcut: Cmd/Ctrl + N for new task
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
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === newStatus) return;

    const nextTasks = tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            status: newStatus,
            updated_at: new Date().toISOString(),
            completed_at: newStatus === 'completed' ? new Date().toISOString() : undefined,
          }
        : t
    );
    onTasksChange(nextTasks);
    onTriggerToast?.(`Moved to ${newStatus.replace('_', ' ').toUpperCase()}`, 'info');
  };

  const handleToggleComplete = (task: Task) => {
    const isCompleted = task.status === 'completed';
    const nextStatus: TaskStatus = isCompleted ? 'pending' : 'completed';

    const nextTasks = tasks.map((t) =>
      t.id === task.id
        ? {
            ...t,
            status: nextStatus,
            updated_at: new Date().toISOString(),
            completed_at: nextStatus === 'completed' ? new Date().toISOString() : undefined,
          }
        : t
    );
    onTasksChange(nextTasks);
    onTriggerToast?.(
      nextStatus === 'completed' ? '✓ Task marked as Done' : 'Task moved to Backlog',
      nextStatus === 'completed' ? 'success' : 'info'
    );
  };

  const handleDeleteTask = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    const desc = target?.description.slice(0, 24) ?? 'Task';
    const nextTasks = tasks.filter((t) => t.id !== taskId);
    onTasksChange(nextTasks);
    onTriggerToast?.(`"${desc}" deleted`, 'info');
  };

  const visibleTasks = tasks.filter((t) => {
    if (filter === 'all') return true;
    if (filter === 'overdue') {
      return t.due_date && t.status !== 'completed' && new Date(t.due_date).getTime() < Date.now();
    }
    return t.priority === filter;
  });

  const tasksByCol = (col: TaskStatus) => visibleTasks.filter((t) => t.status === col);

  const completedCount = tasks.filter((t) => t.status === 'completed').length;
  const overdueCount = tasks.filter(
    (t) => t.due_date && t.status !== 'completed' && new Date(t.due_date).getTime() < Date.now()
  ).length;
  const completionPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  return (
    <div className="animate-taskair-fade-in">
      {/* ─── Top Header & Controls ────────────────────────────────────────── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* Display heading in weight 400 per DESIGN.md */}
            <h1
              className="display-md"
              style={{
                color: 'var(--color-ink)',
                margin: 0,
              }}
            >
              Task Management
            </h1>
            <span className="badge-pill">
              E2E Encrypted
            </span>
          </div>
          <p className="body-sm" style={{ color: 'var(--color-muted)', marginTop: '4px' }}>
            {tasks.length} tasks · {completedCount} completed ({completionPct}%)
            {overdueCount > 0 && (
              <span style={{ color: 'var(--color-semantic-error)', fontWeight: 500, marginLeft: '6px' }}>
                · {overdueCount} overdue
              </span>
            )}
          </p>
        </div>

        {/* Action Toolbar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Priority Filter Pills */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            {(['all', 'high', 'medium', 'low', 'overdue'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                style={{
                  fontSize: '12px',
                  fontWeight: filter === f ? 600 : 400,
                  fontFamily: 'var(--font-sans)',
                  padding: '0 12px',
                  height: '32px',
                  borderRadius: 'var(--rounded-pill)',
                  border: `1px solid ${
                    filter === f
                      ? f === 'overdue'
                        ? 'var(--color-semantic-error)'
                        : 'var(--color-ink)'
                      : 'var(--color-hairline)'
                  }`,
                  background:
                    filter === f
                      ? f === 'overdue'
                        ? 'var(--color-semantic-error)'
                        : 'var(--color-ink)'
                      : 'var(--color-surface-card)',
                  color: filter === f ? 'var(--color-canvas)' : f === 'overdue' ? 'var(--color-semantic-error)' : 'var(--color-body)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: 'none',
                }}
              >
                {f === 'overdue' ? '⚠ Overdue' : f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          {/* View Toggle (Kanban vs List) */}
          <div
            style={{
              display: 'inline-flex',
              background: 'var(--color-surface-card)',
              border: '1px solid var(--color-hairline)',
              borderRadius: 'var(--rounded-md)',
              padding: '2px',
              gap: '2px',
            }}
          >
            <button
              type="button"
              onClick={() => setView('kanban')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0 10px',
                height: '28px',
                fontSize: '12px',
                fontWeight: 500,
                borderRadius: 'var(--rounded-xs)',
                border: 'none',
                cursor: 'pointer',
                background: view === 'kanban' ? 'var(--color-canvas-soft-2)' : 'transparent',
                color: view === 'kanban' ? 'var(--color-ink)' : 'var(--color-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
                <rect x="1" y="1" width="4" height="14" rx="1" />
                <rect x="6" y="1" width="4" height="14" rx="1" />
                <rect x="11" y="1" width="4" height="14" rx="1" />
              </svg>
              Board
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0 10px',
                height: '28px',
                fontSize: '12px',
                fontWeight: 500,
                borderRadius: 'var(--rounded-xs)',
                border: 'none',
                cursor: 'pointer',
                background: view === 'list' ? 'var(--color-canvas-soft-2)' : 'transparent',
                color: view === 'list' ? 'var(--color-ink)' : 'var(--color-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
                <rect x="1" y="2" width="14" height="3" rx="1" />
                <rect x="1" y="7" width="14" height="3" rx="1" />
                <rect x="1" y="12" width="14" height="3" rx="1" />
              </svg>
              List
            </button>
          </div>

          {/* Search Trigger Button */}
          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              className="btn-secondary"
              style={{
                height: '32px',
                padding: '0 12px',
                fontSize: '13px',
                gap: '6px',
              }}
            >
              <span style={{ fontSize: '13px' }}>🔍</span>
              <span>Search</span>
              <kbd
                style={{
                  fontSize: '10px',
                  background: 'var(--color-canvas-soft-2)',
                  padding: '1px 5px',
                  borderRadius: 'var(--rounded-xs)',
                  border: '1px solid var(--color-hairline)',
                  color: 'var(--color-muted)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                ⌘K
              </kbd>
            </button>
          )}

          {/* Sync Trigger Button */}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="btn-secondary"
              style={{
                height: '32px',
                padding: '0 12px',
                fontSize: '13px',
                gap: '6px',
              }}
            >
              <LoadingDevSlot
                variant="atom"
                size={16}
                color={refreshing ? '#f54e00' : 'currentColor'}
                duration={1200}
              />
              <span>{refreshing ? 'Syncing…' : 'Sync'}</span>
            </button>
          )}

          {/* New Task Button (Primary Cursor Orange CTA) */}
          <button
            type="button"
            id="new-task-btn"
            onClick={() => onOpenModal?.(null)}
            className="btn-primary"
            style={{
              height: '32px',
              padding: '0 14px',
              fontSize: '13px',
              gap: '6px',
            }}
          >
            <span>+</span>
            <span>Add Task</span>
            <kbd
              style={{
                fontSize: '10px',
                background: 'rgba(255, 255, 255, 0.25)',
                padding: '1px 4px',
                borderRadius: 'var(--rounded-xs)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              ⌘N
            </kbd>
          </button>
        </div>
      </div>

      {/* ─── Global Progress Bar (Cursor hairline track) ────────────────── */}
      <div style={{ marginBottom: '24px' }}>
        <div
          style={{
            height: '4px',
            background: 'var(--color-hairline)',
            borderRadius: 'var(--rounded-pill)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${completionPct}%`,
              background: 'var(--color-primary)',
              borderRadius: 'var(--rounded-pill)',
              transition: 'width 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </div>
      </div>

      {/* ─── Board / List Content ─────────────────────────────────────────── */}
      <div>
        {view === 'kanban' && (
          <div
            style={{
              display: 'flex',
              gap: '18px',
              overflowX: 'auto',
              paddingBottom: '24px',
              alignItems: 'flex-start',
            }}
          >
            {COLUMNS.map((col) => (
              <Column
                key={col.id}
                id={col.id}
                label={col.label}
                dotColor={col.dotColor}
                tasks={tasksByCol(col.id)}
                onTaskClick={(t) => onOpenModal?.(t)}
                onToggleComplete={handleToggleComplete}
                onDelete={handleDeleteTask}
                onDrop={handleDrop}
                onQuickAdd={(status) => onOpenModal?.({ status } as Task)}
              />
            ))}
          </div>
        )}

        {view === 'list' && (
          <div
            style={{
              background: 'var(--color-surface-card)',
              border: '1px solid var(--color-hairline)',
              borderRadius: 'var(--rounded-lg)',
              overflow: 'hidden',
              boxShadow: 'none',
            }}
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}></th>
                  <th>Task Description</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Due Date</th>
                  <th>Tags</th>
                  <th>ID</th>
                  <th style={{ width: '48px', textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleTasks.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--color-muted)' }}>
                      No tasks found matching filter.
                    </td>
                  </tr>
                ) : (
                  visibleTasks.map((task) => {
                    const done = task.status === 'completed';
                    const overdue =
                      task.due_date && !done && new Date(task.due_date).getTime() < Date.now();

                    const priorityPillClass =
                      task.priority === 'high'
                        ? 'timeline-pill-thinking'
                        : task.priority === 'medium'
                        ? 'timeline-pill-edit'
                        : 'timeline-pill-read';

                    return (
                      <tr
                        key={task.id}
                        onClick={() => onOpenModal?.(task)}
                        style={{ cursor: 'pointer', transition: 'background 0.15s ease' }}
                      >
                        {/* Checkbox column */}
                        <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleToggleComplete(task)}
                            style={{
                              width: '18px',
                              height: '18px',
                              borderRadius: '50%',
                              border: done
                                ? '1.5px solid var(--color-semantic-success)'
                                : '1.5px solid var(--color-hairline-strong)',
                              background: done ? 'var(--color-semantic-success)' : 'transparent',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          >
                            {done && (
                              <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                                <path
                                  d="M1 4L3.5 6.5L9 1"
                                  stroke="#ffffff"
                                  strokeWidth="1.8"
                                  strokeLinecap="round"
                                />
                              </svg>
                            )}
                          </button>
                        </td>

                        {/* Description */}
                        <td
                          style={{
                            maxWidth: '360px',
                            textDecoration: done ? 'line-through' : 'none',
                            color: done ? 'var(--color-muted)' : 'var(--color-ink)',
                            fontWeight: 400,
                            fontSize: '14px',
                          }}
                        >
                          {task.description}
                        </td>

                        {/* Priority — AI Timeline Pastel Pill */}
                        <td>
                          <span className={priorityPillClass}>
                            {task.priority.toUpperCase()}
                          </span>
                        </td>

                        {/* Status */}
                        <td>
                          {task.status === 'completed' ? (
                            <span className="timeline-pill-grep">DONE</span>
                          ) : task.status === 'in_progress' ? (
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 600,
                                letterSpacing: '0.88px',
                                textTransform: 'uppercase',
                                padding: '4px 10px',
                                borderRadius: 'var(--rounded-pill)',
                                background: 'var(--color-canvas-soft-2)',
                                border: '1px solid var(--color-hairline)',
                                color: 'var(--color-ink)',
                              }}
                            >
                              IN PROGRESS
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 600,
                                letterSpacing: '0.88px',
                                textTransform: 'uppercase',
                                padding: '4px 10px',
                                borderRadius: 'var(--rounded-pill)',
                                background: 'var(--color-canvas-soft)',
                                border: '1px solid var(--color-hairline)',
                                color: 'var(--color-muted)',
                              }}
                            >
                              BACKLOG
                            </span>
                          )}
                        </td>

                        {/* Due Date in JetBrains Mono */}
                        <td
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '12px',
                            color: overdue ? 'var(--color-semantic-error)' : 'var(--color-muted)',
                            fontWeight: overdue ? 600 : 400,
                          }}
                        >
                          {task.due_date
                            ? `${overdue ? '⚠ ' : ''}${new Date(task.due_date).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                              })}`
                            : '—'}
                        </td>

                        {/* Tags */}
                        <td>
                          {task.tags.map((t) => (
                            <span
                              key={t}
                              style={{
                                fontSize: '11px',
                                padding: '2px 8px',
                                borderRadius: 'var(--rounded-pill)',
                                background: 'var(--color-canvas-soft-2)',
                                color: 'var(--color-body)',
                                border: '1px solid var(--color-hairline)',
                                marginRight: '4px',
                              }}
                            >
                              #{t}
                            </span>
                          ))}
                        </td>

                        {/* Short ID in JetBrains Mono */}
                        <td
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '11px',
                            color: 'var(--color-muted-soft)',
                          }}
                        >
                          #{task.id.slice(0, 6)}
                        </td>

                        {/* Delete action */}
                        <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task.id)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--color-muted)',
                              cursor: 'pointer',
                              padding: '4px',
                              borderRadius: 'var(--rounded-xs)',
                              lineHeight: 1,
                            }}
                            title="Delete task"
                            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--color-semantic-error)')}
                            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-muted)')}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
