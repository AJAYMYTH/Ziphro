import { useState, useEffect, useRef } from 'react';
import Fuse from 'fuse.js';
import type { Task } from '../lib/types';

interface SearchPaletteProps {
  tasks: Task[];
  isOpen: boolean;
  onClose: () => void;
  onSelectTask: (task: Task) => void;
}

export default function SearchPalette({ tasks, isOpen, onClose, onSelectTask }: SearchPaletteProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Task[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Initialize Fuse.js
  const fuse = new Fuse(tasks, {
    keys: ['description', 'tags', 'priority', 'status'],
    threshold: 0.4,
  });

  // Handle fuzzy searching on query changes
  useEffect(() => {
    if (!query.trim()) {
      // Show first 5 pending/in_progress tasks by default if query is empty
      const defaultTasks = tasks
        .filter(t => t.status !== 'completed')
        .slice(0, 5);
      setResults(defaultTasks);
      setSelectedIndex(0);
      return;
    }

    const searchResults = fuse.search(query).map(r => r.item);
    setResults(searchResults);
    setSelectedIndex(0);
  }, [query, tasks]);

  // Focus input on mount / open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      setQuery('');
    }
  }, [isOpen]);

  // Keyboard navigation & global triggers
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => (results.length > 0 ? (prev + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev => (results.length > 0 ? (prev - 1 + results.length) % results.length : 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (results[selectedIndex]) {
          onSelectTask(results[selectedIndex]);
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, results, selectedIndex, onClose, onSelectTask]);

  // Scroll active item into view
  useEffect(() => {
    const activeItem = resultsRef.current?.children[selectedIndex] as HTMLElement;
    if (activeItem) {
      activeItem.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 150,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '80px 16px 16px',
        background: 'rgba(0, 0, 0, 0.4)',
        backdropFilter: 'blur(8px)',
        animation: 'palette-fade-in 0.15s ease-out forwards',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: 'var(--color-canvas)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--rounded-lg)',
          width: '100%',
          maxWidth: '540px',
          boxShadow: 'var(--shadow-l5)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '440px',
          animation: 'palette-scale-in 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input bar */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '16px 20px',
          borderBottom: '1px solid var(--color-hairline)',
          background: 'var(--color-canvas-soft)',
        }}>
          <span style={{ fontSize: '18px', opacity: 0.6 }}>🔍</span>
          <input
            ref={inputRef}
            type="text"
            placeholder="Search tasks by description, tags, priority..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: '15px',
              color: 'var(--color-ink)',
              width: '100%',
            }}
          />
          <span style={{
            fontSize: '11px',
            color: 'var(--color-mute)',
            background: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: '4px',
            padding: '2px 6px',
            fontFamily: 'var(--font-mono)'
          }}>ESC</span>
        </div>

        {/* Results list */}
        <div
          ref={resultsRef}
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '8px 0',
          }}
        >
          {results.length === 0 ? (
            <div style={{
              padding: '32px 24px',
              textAlign: 'center',
              color: 'var(--color-mute)',
              fontSize: '13px'
            }}>
              No matching tasks found.
            </div>
          ) : (
            results.map((task, index) => {
              const active = index === selectedIndex;
              const overdue = task.due_date && task.status !== 'completed' && new Date(task.due_date) < new Date();
              return (
                <div
                  key={task.id}
                  onClick={() => {
                    onSelectTask(task);
                    onClose();
                  }}
                  onMouseEnter={() => setSelectedIndex(index)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    padding: '12px 20px',
                    background: active ? 'var(--color-canvas-soft-2)' : 'transparent',
                    cursor: 'pointer',
                    transition: 'background 0.1s ease',
                    borderLeft: `2px solid ${active ? 'var(--color-primary)' : 'transparent'}`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{
                      fontSize: '13px',
                      fontWeight: 500,
                      color: 'var(--color-ink)',
                      textDecoration: task.status === 'completed' ? 'line-through' : 'none',
                      opacity: task.status === 'completed' ? 0.6 : 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                    }}>
                      {task.description}
                    </span>
                    <span className={`status-dot ${task.priority === 'high' ? 'priority-tag-high' : task.priority === 'medium' ? 'priority-tag-medium' : 'priority-tag-low'}`} style={{ padding: '1px 6px', fontSize: '10px' }}>
                      {task.priority}
                    </span>
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className={`status-dot ${task.status === 'completed' ? 'status-completed' : task.status === 'in_progress' ? 'status-in-progress' : 'status-pending'}`} style={{ padding: '0px 6px', fontSize: '9px' }}>
                      {task.status.replace('_', ' ')}
                    </span>

                    {task.due_date && (
                      <span style={{
                        fontSize: '11px',
                        fontFamily: 'var(--font-mono)',
                        color: overdue ? 'var(--color-error)' : 'var(--color-mute)'
                      }}>
                        📅 {new Date(task.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </span>
                    )}

                    {task.tags.map(tag => (
                      <span
                        key={tag}
                        style={{
                          fontSize: '10px',
                          color: 'var(--color-mute)',
                          background: 'var(--color-canvas-soft)',
                          border: '1px solid var(--color-hairline)',
                          borderRadius: '999px',
                          padding: '0px 6px',
                        }}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer shortcuts helper */}
        <div style={{
          padding: '10px 20px',
          borderTop: '1px solid var(--color-hairline)',
          background: 'var(--color-canvas-soft)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '11px',
          color: 'var(--color-mute)',
        }}>
          <div style={{ display: 'flex', gap: '16px' }}>
            <span><kbd>↑↓</kbd> Navigate</span>
            <span><kbd>↵</kbd> Select</span>
          </div>
          <span>Fuzzy matching active</span>
        </div>
      </div>

      <style>{`
        @keyframes palette-fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes palette-scale-in {
          from { transform: scale(0.95); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
        kbd {
          background: var(--color-canvas);
          border: 1px solid var(--color-hairline);
          border-radius: 3px;
          padding: 1px 4px;
          font-family: var(--font-mono);
          font-size: 9px;
        }
      `}</style>
    </div>
  );
}
