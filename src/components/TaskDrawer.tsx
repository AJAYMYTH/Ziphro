import { useState, useEffect, useRef } from 'react';
import type { Task, Priority, TaskStatus } from '../lib/types';

interface TaskDrawerProps {
  task: Task;
  onClose: () => void;
  onSave: (taskData: Partial<Task>) => void;
  onDelete?: (taskId: string) => void;
}

export default function TaskDrawer({ task, onClose, onSave, onDelete }: TaskDrawerProps) {
  const [description, setDescription] = useState(task.description);
  const [priority, setPriority] = useState<Priority>(task.priority);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [dueDate, setDueDate] = useState(task.due_date?.slice(0, 10) ?? '');
  const [tags, setTags] = useState(task.tags.join(', '));
  const [notes, setNotes] = useState(task.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    setDescription(task.description);
    setPriority(task.priority);
    setStatus(task.status);
    setDueDate(task.due_date?.slice(0, 10) ?? '');
    setTags(task.tags.join(', '));
    setNotes(task.notes ?? '');
  }, [task]);

  const handleLocalSave = async () => {
    if (!description.trim()) return;
    setSaving(true);

    const updatedData: Partial<Task> = {
      description: description.trim(),
      priority,
      status,
      due_date: dueDate ? new Date(dueDate).toISOString() : undefined,
      tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
      notes: notes.trim() || undefined,
    };

    if (status === 'completed' && task.status !== 'completed') {
      updatedData.completed_at = new Date().toISOString();
    } else if (status !== 'completed') {
      updatedData.completed_at = undefined;
    }

    await onSave(updatedData);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const handleDelete = () => {
    if (onDelete && confirm('Are you sure you want to delete this task?')) {
      onDelete(task.id);
      onClose();
    }
  };

  const priorityOptions: { value: Priority; label: string; activeBg: string }[] = [
    { value: 'high', label: 'High', activeBg: 'var(--color-timeline-thinking)' },
    { value: 'medium', label: 'Medium', activeBg: 'var(--color-timeline-edit)' },
    { value: 'low', label: 'Low', activeBg: 'var(--color-timeline-read)' },
  ];

  const statusOptions: { value: TaskStatus; label: string }[] = [
    { value: 'pending', label: 'Backlog' },
    { value: 'in_progress', label: 'In Progress' },
    { value: 'completed', label: 'Done' },
  ];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        justifyContent: 'flex-end',
        background: 'rgba(38, 37, 30, 0.4)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        animation: 'drawer-fade-in 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={containerRef}
        style={{
          width: '100%',
          maxWidth: '480px',
          height: '100%',
          background: 'var(--color-surface-card)',
          borderLeft: '1px solid var(--color-hairline)',
          boxShadow: 'none',
          display: 'flex',
          flexDirection: 'column',
          animation: 'drawer-slide-in 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '24px 24px 18px',
            borderBottom: '1px solid var(--color-hairline)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--color-muted)',
                fontFamily: 'var(--font-mono)',
                letterSpacing: '0.88px',
                textTransform: 'uppercase',
              }}
            >
              Task Details
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--color-semantic-error)',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: 500,
                }}
              >
                Delete Task
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close details"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: 'var(--rounded-xs)',
                border: '1px solid var(--color-hairline)',
                background: 'var(--color-surface-card)',
                color: 'var(--color-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '16px',
                lineHeight: 1,
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
          }}
        >
          {/* Description */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--color-muted)',
                marginBottom: '8px',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Description
            </label>
            <textarea
              className="form-input"
              style={{
                height: '84px',
                padding: '12px',
                resize: 'none',
                lineHeight: '1.5',
                fontSize: '14px',
              }}
              placeholder="What needs to be done?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {/* Priority */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--color-muted)',
                marginBottom: '8px',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Priority
            </label>
            <div style={{ display: 'flex', gap: '6px' }}>
              {priorityOptions.map((p) => {
                const isSelected = priority === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPriority(p.value)}
                    style={{
                      flex: 1,
                      height: '36px',
                      fontSize: '11px',
                      fontWeight: 600,
                      letterSpacing: '0.5px',
                      textTransform: 'uppercase',
                      borderRadius: 'var(--rounded-md)',
                      border: `1px solid ${isSelected ? 'var(--color-hairline-strong)' : 'var(--color-hairline)'}`,
                      background: isSelected ? p.activeBg : 'var(--color-surface-card)',
                      color: 'var(--color-ink)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Status */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--color-muted)',
                marginBottom: '8px',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Status
            </label>
            <select
              className="form-input"
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              style={{ cursor: 'pointer', height: '38px', fontSize: '13px' }}
            >
              {statusOptions.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {/* Grid for Due Date & Tags */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '11px',
                  fontWeight: 600,
                  color: 'var(--color-muted)',
                  marginBottom: '8px',
                  fontFamily: 'var(--font-mono)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Due Date
              </label>
              <input
                type="date"
                className="form-input"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                style={{ height: '38px', fontSize: '12px', colorScheme: 'light' }}
              />
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '11px',
                  fontWeight: 600,
                  color: 'var(--color-muted)',
                  marginBottom: '8px',
                  fontFamily: 'var(--font-mono)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Tags
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="dev, urgent"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                style={{ height: '38px', fontSize: '13px' }}
              />
            </div>
          </div>

          {/* Hairline Divider */}
          <div style={{ height: '1px', background: 'var(--color-hairline)', margin: '4px 0' }} />

          {/* Notes (Markdown supported code/text area in JetBrains Mono) */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--color-muted)',
                marginBottom: '8px',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Notes & Free-form markdown
            </label>
            <textarea
              className="form-input"
              style={{
                flex: 1,
                minHeight: '180px',
                padding: '14px',
                resize: 'vertical',
                lineHeight: '1.6',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                background: 'var(--color-canvas-soft)',
              }}
              placeholder="Add thoughts, checklist items, or links here..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '16px 24px 24px',
            borderTop: '1px solid var(--color-hairline)',
            display: 'flex',
            gap: '12px',
            justifyContent: 'flex-end',
            background: 'var(--color-canvas-soft)',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
            style={{ height: '36px', padding: '0 16px', fontSize: '13px' }}
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleLocalSave}
            disabled={saving || !description.trim()}
            className="btn-primary"
            style={{
              height: '36px',
              padding: '0 20px',
              fontSize: '13px',
              background: saved ? 'var(--color-semantic-success)' : 'var(--color-primary)',
              transition: 'all 0.15s ease',
            }}
          >
            {saved ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 12 12">
                  <path d="M2 6l3 3 5-5" />
                </svg>
                Saved
              </span>
            ) : saving ? (
              'Saving…'
            ) : (
              'Save changes'
            )}
          </button>
        </div>
      </div>

      <style>{`
        @keyframes drawer-fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes drawer-slide-in {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
      `}</style>
    </div>
  );
}
