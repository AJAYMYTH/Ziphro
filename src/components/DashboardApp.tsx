import { useState, useEffect, useCallback, Component, type ErrorInfo, type ReactNode } from 'react';
import TaskBoard from './TaskBoard';
import TaskModal from './TaskModal';
import EmptyDashboard from './EmptyDashboard';
import TaskDrawer from './TaskDrawer';
import SearchPalette from './SearchPalette';
import { supabase } from '../lib/supabase';
import {
  fetchAndDecryptUserVault,
  encryptVaultPayload,
  VaultDecryptError,
} from '../lib/vaultClient';
import {
  requestCrossTabVaultSession,
  clearVaultSession,
  getVaultSession,
  subscribeVaultLock,
  touchVaultSession,
} from '../lib/vaultSession';
import { mergeTasks, incrementClock } from '@ziphro/crdt';
import type { Task, TaskBundle } from '../lib/types';
import { Atom, ServerLoadingState, TaskToast, TransitionsDevWrapper } from './ui/LoadingDevSlot';

function safeRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class DashboardErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Ziphro Dashboard caught an unhandled error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            maxWidth: '560px',
            margin: '60px auto',
            padding: '40px 32px',
            background: 'var(--color-surface-card, #121211)',
            border: '1px solid var(--color-hairline, #22221f)',
            borderRadius: 'var(--rounded-lg, 12px)',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '32px', marginBottom: '16px' }}>🛡️</div>
          <h2
            className="display-sm"
            style={{
              fontSize: '20px',
              fontWeight: 500,
              color: 'var(--color-ink, #f5f4ef)',
              marginBottom: '10px',
            }}
          >
            Workspace State Restored
          </h2>
          <p
            className="body-sm"
            style={{
              color: 'var(--color-body, #a4a298)',
              marginBottom: '24px',
              lineHeight: 1.5,
              fontSize: '13px',
            }}
          >
            {this.state.error?.message || 'A transient rendering event occurred. Click reload to refresh your zero-knowledge workspace.'}
          </p>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
            <button
              onClick={() => {
                window.location.reload();
              }}
              className="btn-primary"
              style={{ padding: '8px 20px', fontSize: '13px', cursor: 'pointer' }}
            >
              Reload Workspace
            </button>
            <button
              onClick={() => {
                clearVaultSession();
                sessionStorage.clear();
                window.location.replace('/login');
              }}
              className="btn-secondary"
              style={{
                padding: '8px 16px',
                fontSize: '13px',
                cursor: 'pointer',
                background: 'transparent',
                color: 'var(--color-muted)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--rounded-md)',
              }}
            >
              Sign Out
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function PasswordPrompt({
  onSubmit,
  error,
  loading,
}: {
  onSubmit: (pwd: string) => void;
  error: string;
  loading: boolean;
}) {
  const [pwd, setPwd] = useState('');

  const handleSignOut = async () => {
    sessionStorage.clear();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        localStorage.removeItem(k);
      }
    }
    await supabase.auth.signOut().catch(() => {});
    window.location.replace('/login');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(9, 9, 8, 0.75)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        padding: '16px',
      }}
    >
      <div
        className="animate-ziphro-scale-in"
        style={{
          background: 'var(--color-surface-card, #121211)',
          border: '1px solid var(--color-hairline, #22221f)',
          borderRadius: 'var(--rounded-lg, 12px)',
          padding: '36px 32px',
          width: '100%',
          maxWidth: '420px',
          boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
          textAlign: 'center',
          position: 'relative',
        }}
      >
        {/* Security Badge */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            marginBottom: '18px',
            padding: '4px 12px',
            background: 'var(--color-surface-strong, #181816)',
            borderRadius: 'var(--rounded-pill, 9999px)',
            border: '1px solid var(--color-hairline-strong, #2e2c26)',
          }}
        >
          <span style={{ fontSize: '11px' }}>🔒</span>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 600,
              letterSpacing: '0.88px',
              textTransform: 'uppercase',
              color: 'var(--color-ink, #f5f4ef)',
            }}
          >
            AES-256-GCM · Zero-Knowledge
          </span>
        </div>

        <h2
          className="display-sm"
          style={{
            marginBottom: '8px',
            color: 'var(--color-ink, #f5f4ef)',
          }}
        >
          Enter Master Password
        </h2>
        <p
          className="body-sm"
          style={{
            color: 'var(--color-body, #a4a298)',
            marginBottom: '24px',
            lineHeight: '1.5',
          }}
        >
          Your tasks are encrypted locally before syncing. Enter your master password to decrypt your zero-knowledge vault.
        </p>

        <input
          type="password"
          className="form-input"
          placeholder="••••••••••••"
          value={pwd}
          autoFocus
          onChange={(e) => setPwd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSubmit(pwd);
          }}
          style={{
            marginBottom: '16px',
            textAlign: 'center',
            fontSize: '16px',
            height: '42px',
            background: 'var(--color-canvas, #090908)',
            color: 'var(--color-ink, #f5f4ef)',
            border: '1px solid var(--color-hairline, #22221f)',
          }}
        />

        {error && (
          <p
            style={{
              fontSize: '12px',
              color: 'var(--color-semantic-error, #f43f5e)',
              marginBottom: '16px',
              fontWeight: 500,
            }}
          >
            {error}
          </p>
        )}

        <button
          className="btn-primary"
          disabled={loading || !pwd}
          onClick={() => onSubmit(pwd)}
          style={{
            width: '100%',
            justifyContent: 'center',
            height: '40px',
            fontSize: '14px',
            gap: '8px',
            cursor: 'pointer',
          }}
        >
          {loading ? (
            <>
              <Atom size={18} color="#ffffff" duration={1200} easing="ease-in-out" />
              <span>Decrypting Vault…</span>
            </>
          ) : (
            <span>Unlock Workspace</span>
          )}
        </button>

        <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid var(--color-hairline, #22221f)' }}>
          <button
            type="button"
            onClick={handleSignOut}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--color-muted, #73726c)',
              fontSize: '12px',
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            Switch account / Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DashboardApp() {
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [revision, setRevision] = useState(1);

  // Toast feedback state
  const [toast, setToast] = useState<{ message: string; type?: 'success' | 'info' | 'warning' | 'error' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'warning' | 'error' = 'info') => {
    setToast({ message, type });
    const timer = setTimeout(() => {
      setToast(null);
    }, 3200);
    return () => clearTimeout(timer);
  }, []);

  // Global search keyboard shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Check auth and session password on mount
  useEffect(() => {
    let isMounted = true;
    async function checkAuth() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) {
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
              localStorage.removeItem(k);
            }
          }
          window.location.replace('/login');
          return;
        }

        const user = session.user;

        // Ensure a web device is registered for this user (capped at 3.5s timeout)
        try {
          let cachedWebDeviceId = localStorage.getItem(`ziphro_web_device_id_${user.id}`);
          if (!cachedWebDeviceId) {
            const devicePromise = (async () => {
              const { data: existingDevices } = await supabase
                .from('devices')
                .select('id')
                .eq('user_id', user.id)
                .eq('platform', 'web')
                .limit(1);

              if (existingDevices && existingDevices.length > 0) {
                return existingDevices[0].id;
              } else {
                const rawToken = 'web_' + safeRandomId().replace(/-/g, '');
                let syncTokenHash = 'web_hash_' + safeRandomId();
                if (typeof window !== 'undefined' && window.crypto?.subtle) {
                  const tokenBytes = new TextEncoder().encode(rawToken);
                  const digest = await window.crypto.subtle.digest('SHA-256', tokenBytes);
                  syncTokenHash = Array.from(new Uint8Array(digest))
                    .map((b) => b.toString(16).padStart(2, '0'))
                    .join('');
                }

                const { data: newDevice } = await supabase
                  .from('devices')
                  .insert({
                    user_id: user.id,
                    device_name: 'Web Browser',
                    platform: 'web',
                    sync_token_hash: syncTokenHash,
                    expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24 * 90).toISOString(),
                  })
                  .select('id')
                  .single();

                return newDevice?.id;
              }
            })();

            const timeoutPromise = new Promise<null>((r) => setTimeout(() => r(null), 3500));
            cachedWebDeviceId = await Promise.race([devicePromise, timeoutPromise]);
            if (cachedWebDeviceId && isMounted) {
              localStorage.setItem(`ziphro_web_device_id_${user.id}`, cachedWebDeviceId);
            }
          }
        } catch (err) {
          console.warn('Non-fatal device registration warning:', err);
        }

        if (!isMounted) return;

        const vaultSession = await requestCrossTabVaultSession(user.id);
        if (vaultSession) {
          setVaultKey(vaultSession.cryptoKey);
          await loadTasks({ cryptoKey: vaultSession.cryptoKey });
        } else {
          setNeedsPassword(true);
          setLoading(false);
        }
      } catch (authErr) {
        console.error('Fatal checkAuth error:', authErr);
        if (isMounted) {
          setNeedsPassword(true);
          setLoading(false);
        }
      }
    }
    const unsubscribeLock = subscribeVaultLock((reason) => {
      if (!isMounted) return;
      setTasks([]);
      setVaultKey(null);
      setRequestError('');
      setNeedsPassword(true);
      setLoading(false);
      if (reason === 'expired') {
        setPasswordError('Vault locked after inactivity. Enter your master password to unlock.');
      }
    });
    checkAuth();
    return () => {
      isMounted = false;
      unsubscribeLock();
    };
  }, []);

  const loadTasks = async (
    authSecret: { password?: string; cryptoKey?: CryptoKey },
    opts?: { throwOnRequestError?: boolean }
  ) => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const result = await fetchAndDecryptUserVault({
        accessToken: session.access_token,
        userId: session.user.id,
        password: authSecret.password,
        cryptoKey: authSecret.cryptoKey,
        signal: controller.signal,
      }).finally(() => clearTimeout(timeoutId));

      if (result.bundle) {
        setRevision(result.revision || 1);
        setTasks((prev) => mergeTasks(prev, result.bundle?.tasks || [], 'web'));
      } else {
        if (result.revision) setRevision(result.revision);
        setTasks([]);
      }

      if (result.deviceId) {
        localStorage.setItem(`ziphro_web_device_id_${session.user.id}`, result.deviceId);
      }

      setNeedsPassword(false);
      setVaultKey(result.session.cryptoKey);
      setPasswordError('');
      setRequestError('');
    } catch (err) {
      console.error(err);
      if (err instanceof VaultDecryptError) {
        clearVaultSession({ reason: 'decrypt-error' });
        setVaultKey(null);
        setPasswordError(err.message || 'Failed to decrypt vault. Incorrect master password?');
        setNeedsPassword(true);
        setRequestError('');
        if (opts?.throwOnRequestError) throw err;
      } else {
        if (opts?.throwOnRequestError) throw err;
        setRequestError(
          err instanceof Error ? err.message : 'Unable to sync vault from server.'
        );
      }
    } finally {
      setLoading(false);
      setPasswordLoading(false);
    }
  };

  const handleRefresh = async () => {
    if (!vaultKey || refreshing) return;
    touchVaultSession();
    setRefreshing(true);
    try {
      await loadTasks({ cryptoKey: vaultKey }, { throwOnRequestError: true });
      showToast('✦ Vault synchronized with cloud', 'success');
    } catch (err) {
      console.error('Refresh tasks failed:', err);
      showToast('Sync check failed. Working offline.', 'warning');
    } finally {
      setRefreshing(false);
    }
  };

  const handlePasswordSubmit = async (pwd: string) => {
    if (!pwd) return;
    setPasswordError('');
    setRequestError('');
    setPasswordLoading(true);
    await loadTasks({ password: pwd });
  };

  const handleRetrySync = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      window.location.replace('/login');
      return;
    }
    const active =
      getVaultSession(session.user.id) || (await requestCrossTabVaultSession(session.user.id));
    if (!active) {
      setRequestError('');
      setNeedsPassword(true);
      return;
    }
    setRequestError('');
    setLoading(true);
    setVaultKey(active.cryptoKey);
    await loadTasks({ cryptoKey: active.cryptoKey });
  };

  const saveTasks = async (nextTasks: Task[]) => {
    if (!vaultKey) return;
    touchVaultSession();
    setTasks(nextTasks);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;

      const nextRev = revision + 1;
      const bundle: TaskBundle = {
        tasks: nextTasks,
        schema_version: '2',
        exported_at: new Date().toISOString(),
      };

      const plaintext = JSON.stringify(bundle);
      const { blob, payloadHash } = await encryptVaultPayload({
        plaintext,
        userId: session.user.id,
        cryptoKey: vaultKey,
        revision: nextRev,
      });
      const ciphertextHash = payloadHash;

      const deviceId = localStorage.getItem(`ziphro_web_device_id_${session.user.id}`) || 'web';

      const res = await fetch('/api/v1/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          encrypted_blob: blob,
          encryptedPayload: blob,
          checksum: ciphertextHash,
          payloadHash: ciphertextHash,
          expected_revision: revision,
          expectedRevision: revision,
          device_id: deviceId,
          deviceId: deviceId,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || `HTTP ${res.status}`);
      }

      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message || 'Sync response failed');
      if (json.data?.revision) {
        setRevision(json.data.revision);
      } else {
        setRevision(nextRev);
      }
      if (json.data?.device_id) {
        localStorage.setItem(`ziphro_web_device_id_${session.user.id}`, json.data.device_id);
      }
    } catch (err) {
      console.error('Failed to sync tasks to Supabase:', err);
      showToast('Offline mode: changes saved locally', 'warning');
    }
  };

  const handleTasksChange = (nextTasks: Task[]) => {
    saveTasks(nextTasks);
  };

  const openModal = useCallback((task: Task | null = null) => {
    setSelectedTask(task);
    setModalOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setSelectedTask(null);
  }, []);

  const handleSaveTask = async (taskData: Partial<Task>) => {
    let nextTasks: Task[];
    if (selectedTask) {
      // Edit mode: increment vector clock for web client
      nextTasks = tasks.map((t) =>
        t.id === selectedTask.id
          ? ({
              ...t,
              ...taskData,
              updated_at: new Date().toISOString(),
              vector_clock: incrementClock(t.vector_clock || {}, 'web'),
            } as Task)
          : t
      );
      showToast('✓ Task updated', 'success');
    } else {
      // Add mode
      const newTask: Task = {
        id: safeRandomId(),
        description: taskData.description || '',
        priority: taskData.priority || 'medium',
        status: taskData.status || 'pending',
        tags: taskData.tags || [],
        due_date: taskData.due_date,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        device_id: 'web',
        vector_clock: { web: 1 },
      };
      nextTasks = [...tasks, newTask];
      showToast('✦ New task created', 'success');
    }
    await saveTasks(nextTasks);
    closeModal();
  };

  const handleDeleteTask = async (taskId: string) => {
    const nextTasks = tasks.filter((t) => t.id !== taskId);
    await saveTasks(nextTasks);
    closeModal();
    showToast('Task removed', 'info');
  };

  const handleSeedTasks = async () => {
    const seed: Task[] = [
      {
        id: safeRandomId(),
        description: 'Ship Ziphro v1.0 to production',
        priority: 'high',
        status: 'in_progress',
        tags: ['release', 'backend'],
        due_date: new Date(Date.now() + 86400000).toISOString(),
        created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
        updated_at: new Date().toISOString(),
        device_id: 'web',
        vector_clock: { web: 1 },
      },
      {
        id: safeRandomId(),
        description: 'Write MCP integration documentation',
        priority: 'high',
        status: 'pending',
        tags: ['docs', 'mcp'],
        due_date: new Date(Date.now() + 86400000 * 2).toISOString(),
        created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
        updated_at: new Date().toISOString(),
        device_id: 'web',
        vector_clock: { web: 1 },
      },
      {
        id: safeRandomId(),
        description: 'Run final E2E tests before release',
        priority: 'high',
        status: 'pending',
        tags: ['testing', 'qa'],
        due_date: new Date(Date.now() + 86400000).toISOString(),
        created_at: new Date(Date.now() - 86400000).toISOString(),
        updated_at: new Date().toISOString(),
        device_id: 'web',
        vector_clock: { web: 1 },
      },
      {
        id: safeRandomId(),
        description: 'Add drag-and-drop to Kanban board',
        priority: 'medium',
        status: 'completed',
        tags: ['frontend', 'ux'],
        completed_at: new Date(Date.now() - 86400000 * 3).toISOString(),
        created_at: new Date(Date.now() - 86400000 * 8).toISOString(),
        updated_at: new Date().toISOString(),
        device_id: 'web',
        vector_clock: { web: 1 },
      },
    ];
    await saveTasks(seed);
    showToast('Sample tasks loaded into vault', 'success');
  };

  if (loading) {
    return (
      <div className="animate-ziphro-fade-in" style={{ padding: '24px 0' }}>
        <ServerLoadingState
          title="Loading workspace from server…"
          subtitle="Connecting to sync endpoint & decrypting zero-knowledge vault with AES-256-GCM"
          size={48}
          color="#f54e00"
          duration={1600}
        />

        {/* Skeleton Kanban Columns outline in warm cream and hairline borders */}
        <div style={{ display: 'flex', gap: '18px', opacity: 0.5, marginTop: '16px' }}>
          {['Backlog', 'In Progress', 'Done'].map((col) => (
            <div
              key={col}
              style={{
                flex: 1,
                minWidth: '280px',
                maxWidth: '380px',
                background: 'var(--color-surface-card)',
                border: '1px solid var(--color-hairline)',
                borderRadius: 'var(--rounded-lg)',
                padding: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
                <div className="loading-skeleton-bar" style={{ width: '80px', height: '16px' }} />
                <div className="loading-skeleton-bar" style={{ width: '28px', height: '16px', borderRadius: 'var(--rounded-pill)' }} />
              </div>
              <div style={{ height: '1px', background: 'var(--color-hairline)', marginBottom: '14px' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {[80, 56, 72].map((h, i) => (
                  <div
                    key={i}
                    className="loading-skeleton-bar"
                    style={{ height: `${h}px`, borderRadius: 'var(--rounded-lg)' }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (needsPassword) {
    return (
      <PasswordPrompt
        onSubmit={handlePasswordSubmit}
        error={passwordError}
        loading={passwordLoading}
      />
    );
  }

  if (requestError) {
    return (
      <div
        style={{
          background: 'var(--color-surface-card)',
          border: '1px solid var(--color-hairline)',
          borderRadius: 'var(--rounded-lg)',
          padding: '28px',
          maxWidth: '480px',
          margin: '48px auto',
          textAlign: 'center',
        }}
      >
        <h2 className="display-sm" style={{ marginBottom: '8px', color: 'var(--color-ink)' }}>
          Vault Sync Unavailable
        </h2>
        <p
          className="body-sm"
          style={{ color: 'var(--color-semantic-error)', marginBottom: '20px', lineHeight: '1.5' }}
        >
          {requestError}
        </p>
        <button
          onClick={handleRetrySync}
          className="btn-primary"
          style={{ justifyContent: 'center', padding: '0 20px', height: '38px' }}
        >
          Retry Sync
        </button>
      </div>
    );
  }

  return (
    <DashboardErrorBoundary>
      <TransitionsDevWrapper animation="fade-up">
        {tasks.length === 0 ? (
          <EmptyDashboard
            onOpenModal={() => openModal(null)}
            onRefresh={handleRefresh}
            refreshing={refreshing}
            onSeedTasks={handleSeedTasks}
          />
        ) : (
          <TaskBoard
            tasks={tasks}
            onTasksChange={handleTasksChange}
            onOpenModal={openModal}
            onRefresh={handleRefresh}
            refreshing={refreshing}
            onOpenSearch={() => setSearchOpen(true)}
            onTriggerToast={showToast}
          />
        )}

        {modalOpen &&
          (selectedTask ? (
            <TaskDrawer
              task={selectedTask}
              onClose={closeModal}
              onSave={handleSaveTask}
              onDelete={handleDeleteTask}
            />
          ) : (
            <TaskModal
              task={null}
              onClose={closeModal}
              onSave={handleSaveTask}
            />
          ))}

        <SearchPalette
          tasks={tasks}
          isOpen={searchOpen}
          onClose={() => setSearchOpen(false)}
          onSelectTask={(task) => openModal(task)}
        />

        {toast && (
          <TaskToast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast(null)}
          />
        )}
      </TransitionsDevWrapper>
    </DashboardErrorBoundary>
  );
}
