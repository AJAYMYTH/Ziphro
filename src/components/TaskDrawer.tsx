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
    // Esc key close handler
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Sync state with task change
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
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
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
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        justifyContent: 'flex-end',
        background: 'rgba(0, 0, 0, 0.2)',
        backdropFilter: 'blur(4px)',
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
          maxWidth: '460px',
          height: '100%',
          background: 'var(--color-canvas)',
          borderLeft: '1px solid var(--color-hairline)',
          boxShadow: 'var(--shadow-l5)',
          display: 'flex',
          flexDirection: 'column',
          animation: 'drawer-slide-in 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          padding: '24px 24px 16px',
          borderBottom: '1px solid var(--color-hairline)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--color-mute)', fontFamily: 'var(--font-mono)' }}>TASK DETAILS</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {onDelete && (
              <button
                onClick={handleDelete}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--color-error)',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: 500,
                  marginRight: '12px',
                }}
              >
                Delete Task
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Close details"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                border: '1px solid var(--color-hairline)',
                background: 'var(--color-canvas)',
                color: 'var(--color-mute)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '16px',
                lineHeight: 1,
              }}
            >
              ×
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Description */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--color-mute)', marginBottom: '8px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Description
            </label>
            <textarea
              className="form-input"
              style={{
                height: '80px',
                padding: '10px 12px',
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
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--color-mute)', marginBottom: '8px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Priority
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              {priorityOptions.map((p) => (
                <button
                  key={p.value}
                  onClick={() => setPriority(p.value)}
                  style={{
                    flex: 1,
                    height: '36px',
                    fontSize: '12px',
                    fontWeight: priority === p.value ? 500 : 400,
                    borderRadius: 'var(--rounded-sm)',
                    border: `1px solid ${priority === p.value ? 'var(--color-ink)' : 'var(--color-hairline)'}`,
                    background: priority === p.value ? 'var(--color-primary)' : 'var(--color-canvas)',
                    color: priority === p.value ? '#fff' : 'var(--color-body)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Status */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--color-mute)', marginBottom: '8px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Status
            </label>
            <select
              className="form-input"
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              style={{ cursor: 'pointer', height: '36px', fontSize: '13px' }}
            >
              {statusOptions.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          {/* Grid for Due Date & Tags */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--color-mute)', marginBottom: '8px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Due Date
              </label>
              <input
                type="date"
                className="form-input"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                style={{ height: '36px', fontSize: '12px', colorScheme: 'light' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--color-mute)', marginBottom: '8px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Tags
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="dev, urgent"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                style={{ height: '36px', fontSize: '13px' }}
              />
            </div>
          </div>

          {/* Divider */}
          <div style={{ height: '1px', background: 'var(--color-hairline)', margin: '4px 0' }} />

          {/* Notes (Markdown supported description area) */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--color-mute)', marginBottom: '8px', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Notes & Free-form markdown
            </label>
            <textarea
              className="form-input"
              style={{
                flex: 1,
                minHeight: '180px',
                padding: '12px',
                resize: 'vertical',
                lineHeight: '1.6',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
              }}
              placeholder="Add thoughts, checklist items, or links here..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '16px 24px 24px',
          borderTop: '1px solid var(--color-hairline)',
          display: 'flex',
          gap: '12px',
          justifyContent: 'flex-end',
          background: 'var(--color-canvas-soft)',
        }}>
          <button
            onClick={onClose}
            className="btn-secondary"
            style={{ height: '36px', padding: '0 16px', fontSize: '13px' }}
          >
            Close
          </button>
          <button
            onClick={handleLocalSave}
            disabled={saving || !description.trim()}
            className="btn-primary"
            style={{
              height: '36px',
              padding: '0 20px',
              fontSize: '13px',
              background: saved ? '#0070f3' : 'var(--color-primary)',
              transition: 'all 0.15s ease',
            }}
          >
            {saved ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 12 12"><path d="M2 6l3 3 5-5"/></svg>
                Saved
              </span>
            ) : saving ? (
              'Saving...'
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
