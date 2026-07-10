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
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSave = async () => {
    if (!description.trim()) return;
    setSaving(true);
    await new Promise(r => setTimeout(r, 400));
    onSave?.({
      description: description.trim(), priority, status,
      due_date: dueDate ? new Date(dueDate).toISOString() : undefined,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => onClose(), 500);
  };

  const priorityOptions: { value: Priority; label: string }[] = [
    { value: 'high', label: 'High' },
    { value: 'medium', label: 'Medium' },
    { value: 'low', label: 'Low' },
  ];

  const statusOptions: { value: TaskStatus; label: string }[] = [
    { value: 'pending', label: 'Backlog' },
    { value: 'in_progress', label: 'In Progress' },
    { value: 'completed', label: 'Done' },
  ];

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '16px',
        background: 'rgba(0,0,0,0.25)',
        backdropFilter: 'blur(4px)',
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          background: 'var(--color-canvas)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--rounded-lg)',
          padding: '24px',
          width: '100%',
          maxWidth: '440px',
          boxShadow: 'var(--shadow-l5)',
          animation: 'fade-up 0.2s cubic-bezier(0.16,1,0.3,1) forwards',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 600, letterSpacing: '-0.3px', color: 'var(--color-ink)' }}>
            {isEdit ? 'Edit task' : 'New task'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            style={{
              width: '28px', height: '28px', borderRadius: '50%',
              border: '1px solid var(--color-hairline)',
              background: 'var(--color-canvas)',
              color: 'var(--color-mute)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', fontSize: '16px', lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>

        {/* Description */}
        <div style={{ marginBottom: '16px' }}>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: 500, color: 'var(--color-mute)', marginBottom: '6px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Description *
          </label>
          <input
            ref={inputRef}
            id="task-desc"
            type="text"
            className="form-input"
            placeholder="What needs to be done?"
            value={description}
            onChange={e => setDescription(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleSave(); }}
          />
        </div>

        {/* Priority + Status row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
          {/* Priority */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 500, color: 'var(--color-mute)', marginBottom: '6px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Priority
            </label>
            <div style={{ display: 'flex', gap: '4px' }}>
              {priorityOptions.map(p => (
                <button
                  key={p.value}
                  onClick={() => setPriority(p.value)}
                  style={{
                    flex: 1, height: '32px',
                    fontSize: '12px', fontWeight: priority === p.value ? 500 : 400,
                    borderRadius: 'var(--rounded-sm)',
                    border: `1px solid ${priority === p.value ? 'var(--color-ink)' : 'var(--color-hairline)'}`,
                    background: priority === p.value ? 'var(--color-primary)' : 'var(--color-canvas)',
                    color: priority === p.value ? '#fff' : 'var(--color-body)',
                    cursor: 'pointer', transition: 'all 0.12s',
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Status (edit only) */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 500, color: 'var(--color-mute)', marginBottom: '6px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Status
            </label>
            <select
              className="form-input"
              value={status}
              onChange={e => setStatus(e.target.value as TaskStatus)}
              style={{ height: '32px', fontSize: '12px', cursor: 'pointer' }}
            >
              {statusOptions.map(s => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Due date + Tags row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '24px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 500, color: 'var(--color-mute)', marginBottom: '6px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Due date
            </label>
            <input
              id="task-due"
              type="date"
              className="form-input"
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
              style={{ height: '32px', fontSize: '12px', colorScheme: 'light' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 500, color: 'var(--color-mute)', marginBottom: '6px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Tags
            </label>
            <input
              id="task-tags"
              type="text"
              className="form-input"
              placeholder="dev, urgent"
              value={tags}
              onChange={e => setTags(e.target.value)}
              style={{ height: '32px', fontSize: '12px' }}
            />
          </div>
        </div>

        {/* Divider */}
        <div style={{ height: '1px', background: 'var(--color-hairline)', marginBottom: '16px' }} />

        {/* Footer */}
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{
              height: '32px', padding: '0 16px',
              fontSize: '13px', fontWeight: 500,
              borderRadius: 'var(--rounded-sm)',
              border: '1px solid var(--color-hairline)',
              background: 'var(--color-canvas)',
              color: 'var(--color-body)',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !description.trim()}
            style={{
              height: '32px', padding: '0 16px',
              fontSize: '13px', fontWeight: 500,
              borderRadius: 'var(--rounded-sm)',
              border: 'none',
              background: saved ? '#0070f3' : 'var(--color-primary)',
              color: '#fff',
              cursor: 'pointer',
              opacity: !description.trim() ? 0.5 : 1,
              display: 'flex', alignItems: 'center', gap: '6px',
              transition: 'background 0.2s',
            }}
          >
            {saved ? (
              <>
                <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 12 12"><path d="M2 6l3 3 5-5"/></svg>
                Saved
              </>
            ) : saving ? (
              <>
                <span style={{ width: '10px', height: '10px', border: '1.5px solid rgba(255,255,255,0.4)', borderTop: '1.5px solid #fff', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.6s linear infinite' }} />
                Saving…
              </>
            ) : isEdit ? 'Save changes' : 'Create task'}
          </button>
        </div>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
