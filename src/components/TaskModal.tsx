import { useState, useEffect, useRef } from 'react';
import type { Task, Priority, TaskStatus } from '../lib/types';

interface TaskModalProps {
  task?: Task | null;
  onClose: () => void;
  onSave?: (task: Partial<Task>) => void;
}

export default function TaskModal({ task, onClose, onSave }: TaskModalProps) {
  const [description, setDescription] = useState(task?.description ?? '');
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'medium');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'pending');
  const [dueDate, setDueDate] = useState(task?.due_date?.slice(0, 10) ?? '');
  const [tags, setTags] = useState(task?.tags.join(', ') ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const isEdit = !!task;

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 60);
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSave = async () => {
    if (!description.trim()) return;
    setSaving(true);
    await new Promise((r) => setTimeout(r, 400));
    onSave?.({
      description: description.trim(),
      priority,
      status,
      due_date: dueDate ? new Date(dueDate).toISOString() : undefined,
      tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => onClose(), 500);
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
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        background: 'rgba(38, 37, 30, 0.4)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="animate-taskair-scale-in"
        style={{
          background: 'var(--color-surface-card)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--rounded-lg)',
          padding: '28px',
          width: '100%',
          maxWidth: '460px',
          boxShadow: 'none',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h2
            className="display-sm"
            style={{
              color: 'var(--color-ink)',
              margin: 0,
            }}
          >
            {isEdit ? 'Edit task' : 'New task'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close dialog"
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
              transition: 'color 0.15s ease',
            }}
          >
            ✕
          </button>
        </div>

        {/* Description */}
        <div style={{ marginBottom: '18px' }}>
          <label
            style={{
              display: 'block',
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--color-muted)',
              marginBottom: '6px',
              fontFamily: 'var(--font-mono)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Description *
          </label>
          <input
            ref={inputRef}
            id="task-desc"
            type="text"
            className="form-input"
            placeholder="What needs to be done?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave();
            }}
          />
        </div>

        {/* Priority + Status row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '18px' }}>
          {/* Priority */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--color-muted)',
                marginBottom: '6px',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Priority
            </label>
            <div style={{ display: 'flex', gap: '4px' }}>
              {priorityOptions.map((p) => {
                const isSelected = priority === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPriority(p.value)}
                    style={{
                      flex: 1,
                      height: '34px',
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
                marginBottom: '6px',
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
              style={{ height: '34px', fontSize: '13px', cursor: 'pointer', padding: '0 10px' }}
            >
              {statusOptions.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Due date + Tags row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '24px' }}>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--color-muted)',
                marginBottom: '6px',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Due date
            </label>
            <input
              id="task-due"
              type="date"
              className="form-input"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              style={{ height: '34px', fontSize: '12px', colorScheme: 'light', padding: '0 10px' }}
            />
          </div>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--color-muted)',
                marginBottom: '6px',
                fontFamily: 'var(--font-mono)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Tags
            </label>
            <input
              id="task-tags"
              type="text"
              className="form-input"
              placeholder="frontend, sync"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              style={{ height: '34px', fontSize: '13px', padding: '0 10px' }}
            />
          </div>
        </div>

        {/* Hairline Divider */}
        <div style={{ height: '1px', background: 'var(--color-hairline)', marginBottom: '20px' }} />

        {/* Footer */}
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
            style={{ height: '36px', padding: '0 16px', fontSize: '13px' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !description.trim()}
            className="btn-primary"
            style={{
              height: '36px',
              padding: '0 18px',
              fontSize: '13px',
              opacity: !description.trim() ? 0.5 : 1,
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
            ) : isEdit ? (
              'Save changes'
            ) : (
              'Create task'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
