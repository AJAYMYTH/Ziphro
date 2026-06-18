import { useState, useEffect, useCallback } from 'react';
import TaskBoard from './TaskBoard';
import TaskModal from './TaskModal';
import { supabase } from '../lib/supabase';
import { encrypt, decrypt, checksum } from '../lib/crypto';
import type { Task, TaskBundle } from '../lib/types';

function PasswordPrompt({ onSubmit, error, loading }: { onSubmit: (pwd: string) => void; error: string; loading: boolean }) {
  const [pwd, setPwd] = useState('');

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 200,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(11, 11, 21, 0.85)',
      backdropFilter: 'blur(8px)',
    }}>
      <div style={{
        background: 'var(--color-canvas)',
        border: '1px solid var(--color-hairline)',
        borderRadius: 'var(--rounded-lg)',
        padding: '32px',
        width: '100%',
        maxWidth: '380px',
        boxShadow: 'var(--shadow-l5)',
        textAlign: 'center',
      }}>
        <h2 style={{ fontSize: '20px', fontWeight: 600, marginBottom: '8px', color: 'var(--color-ink)' }}>Enter Master Password</h2>
        <p style={{ fontSize: '13px', color: 'var(--color-mute)', marginBottom: '20px', lineHeight: '1.5' }}>
          Enter your master password to decrypt your E2E encrypted tasks.
        </p>
        <input
          type="password"
          className="form-input"
          placeholder="••••••••••••"
          value={pwd}
          onChange={(e) => setPwd(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onSubmit(pwd); }}
          style={{ marginBottom: '16px', textAlign: 'center' }}
        />
        {error && <p style={{ fontSize: '12px', color: 'var(--color-error)', marginBottom: '12px' }}>{error}</p>}
        <button
          className="btn-primary"
          disabled={loading}
          onClick={() => onSubmit(pwd)}
          style={{ width: '100%', justifyContent: 'center', height: '40px' }}
        >
          {loading ? 'Decrypting…' : 'Unlock Board'}
        </button>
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
  
  const [password, setPassword] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Check auth and session password on mount
  useEffect(() => {
    async function checkAuth() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        window.location.href = '/login';
        return;
      }

      const user = session.user;

      // Ensure a web device is registered for this user
      try {
        let cachedWebDeviceId = localStorage.getItem(`taskair_web_device_id_${user.id}`);
        if (!cachedWebDeviceId) {
          const { data: existingDevices } = await supabase
            .from('devices')
            .select('id')
            .eq('user_id', user.id)
            .eq('platform', 'web')
            .limit(1);

          if (existingDevices && existingDevices.length > 0) {
            cachedWebDeviceId = existingDevices[0].id;
          } else {
            const { data: newDevice, error: createError } = await supabase
              .from('devices')
              .insert({
                user_id: user.id,
                device_name: 'Web Browser',
                platform: 'web',
                sync_token: 'web_' + crypto.randomUUID().replace(/-/g, '')
              })
              .select('id')
              .single();
              
            if (createError) throw createError;
            cachedWebDeviceId = newDevice.id;
          }
          if (cachedWebDeviceId) {
            localStorage.setItem(`taskair_web_device_id_${user.id}`, cachedWebDeviceId);
          }
        }
      } catch (err) {
        console.error('Failed to ensure web device registration:', err);
      }

      const storedPwd = sessionStorage.getItem('taskair_master_password');
      if (storedPwd) {
        setPassword(storedPwd);
        await loadTasks(storedPwd);
      } else {
        setNeedsPassword(true);
        setLoading(false);
      }
    }
    checkAuth();
  }, []);

  const loadTasks = async (pwd: string) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const res = await fetch('/sync/download', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${session.access_token}`
        }
      });

      if (res.status === 404) {
        // No sync log exists -> new user
        setTasks([]);
      } else if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || `Failed to download tasks: ${res.status}`);
      } else {
        const json = await res.json();
        if (json.success && json.data?.encrypted_blob) {
          const decrypted = await decrypt(json.data.encrypted_blob as any, pwd);
          const bundle = JSON.parse(decrypted) as TaskBundle;
          setTasks(bundle.tasks || []);
        } else {
          setTasks([]);
        }
      }
      setNeedsPassword(false);
      setPassword(pwd);
      sessionStorage.setItem('taskair_master_password', pwd);
    } catch (err) {
      console.error(err);
      setPasswordError('Failed to decrypt. Incorrect master password?');
      setNeedsPassword(true);
      sessionStorage.removeItem('taskair_master_password');
    } finally {
      setLoading(false);
      setPasswordLoading(false);
    }
  };

  const handleRefresh = async () => {
    if (!password || refreshing) return;
    setRefreshing(true);
    try {
      await loadTasks(password);
    } catch (err) {
      console.error('Refresh tasks failed:', err);
    } finally {
      setRefreshing(false);
    }
  };

  const handlePasswordSubmit = async (pwd: string) => {
    if (!pwd) return;
    setPasswordError('');
    setPasswordLoading(true);
    await loadTasks(pwd);
  };

  const saveTasks = async (nextTasks: Task[]) => {
    if (!password) return;
    setTasks(nextTasks);

    try {
      const bundle: TaskBundle = {
        tasks: nextTasks,
        schema_version: '1',
        exported_at: new Date().toISOString(),
      };

      const plaintext = JSON.stringify(bundle);
      const blobChecksum = await checksum(plaintext);
      const blob = await encrypt(plaintext, password);

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const res = await fetch('/sync/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          encrypted_blob: blob,
          checksum: blobChecksum,
          device_id: localStorage.getItem(`taskair_web_device_id_${session.user.id}`) || 'web'
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || `HTTP ${res.status}`);
      }

      const json = await res.json();
      if (!json.success) throw new Error(json.error?.message || 'Sync response failed');
    } catch (err) {
      console.error('Failed to sync tasks to Supabase:', err);
      alert('Failed to sync tasks to cloud. Will retry on next update.');
    }
  };

  const handleTasksChange = (nextTasks: Task[]) => {
    saveTasks(nextTasks);
  };

  const openModal = useCallback((task = null) => {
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
      // Edit mode
      nextTasks = tasks.map(t => t.id === selectedTask.id ? {
        ...t,
        ...taskData,
        updated_at: new Date().toISOString()
      } as Task : t);
    } else {
      // Add mode
      const newTask: Task = {
        id: crypto.randomUUID(),
        description: taskData.description || '',
        priority: taskData.priority || 'medium',
        status: taskData.status || 'pending',
        tags: taskData.tags || [],
        due_date: taskData.due_date,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        device_id: 'web',
        vector_clock: { 'web': 1 }
      };
      nextTasks = [...tasks, newTask];
    }
    await saveTasks(nextTasks);
    closeModal();
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', height: '200px', alignItems: 'center', justifyContent: 'center', color: 'var(--color-mute)' }}>
        Initializing TaskAir connection…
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

  return (
    <div>
      <TaskBoard
        tasks={tasks}
        onTasksChange={handleTasksChange}
        onOpenModal={openModal}
        onRefresh={handleRefresh}
        refreshing={refreshing}
      />
      {modalOpen && (
        <TaskModal
          task={selectedTask}
          onClose={closeModal}
          onSave={handleSaveTask}
        />
      )}
    </div>
  );
}
