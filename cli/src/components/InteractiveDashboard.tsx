import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import { randomUUID } from 'node:crypto';
import { getAllTasks, insertTask, updateTask, deleteTask, replaceTasks } from '../lib/storage.js';
import { readAuth } from '../lib/auth.js';
import { apiUploadSync, apiDownloadSync } from '../lib/api.js';
import { encrypt, decrypt, checksum } from '../lib/crypto.js';
import { mergeTasks } from '@ziphro/crdt';
import type { Task, Priority, TaskStatus, TaskBundle } from '../lib/types.js';
import { TaskTable, isOverdue } from './TaskTable.js';
import { MiniHeader } from './AsciiHeader.js';
import { BRAND } from '../lib/theme.js';
import { CLI_VERSION } from '../lib/version.js';

type DashboardMode = 'view' | 'add' | 'confirm_delete' | 'search';

export function InteractiveDashboard(): React.ReactElement {
  const { exit } = useApp();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filterStatus, setFilterStatus] = useState<TaskStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mode, setMode] = useState<DashboardMode>('view');

  // Input states for 'add' mode
  const [addDescription, setAddDescription] = useState('');
  const [addPriority, setAddPriority] = useState<Priority>('medium');

  // Input states for 'confirm_delete' mode
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);

  // Transient feedback notification
  const [notice, setNotice] = useState<{ message: string; color: string } | null>(null);

  // Background sync status
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [syncDetail, setSyncDetail] = useState('');

  // Terminal dimensions for responsive layout & pagination
  const [termDimensions, setTermDimensions] = useState(() => ({
    columns: process.stdout?.columns || 80,
    rows: process.stdout?.rows || 24,
  }));

  useEffect(() => {
    const onResize = () => {
      setTermDimensions({
        columns: process.stdout?.columns || 80,
        rows: process.stdout?.rows || 24,
      });
    };
    process.stdout?.on('resize', onResize);
    return () => {
      process.stdout?.off('resize', onResize);
    };
  }, []);

  // Load initial tasks
  const reloadTasks = useCallback(() => {
    try {
      const stored = getAllTasks();
      setTasks(stored);
    } catch {
      setTasks([]);
    }
  }, []);

  useEffect(() => {
    reloadTasks();
  }, [reloadTasks]);

  // Flash notice helper
  const flashNotice = (message: string, color: string = 'cyan', duration: number = 2500) => {
    setNotice({ message, color });
    const timer = setTimeout(() => {
      setNotice(null);
    }, duration);
    return () => clearTimeout(timer);
  };

  // Filtered and sorted tasks
  const filteredTasks = useMemo(() => {
    let result = [...tasks];

    // Status filter
    if (filterStatus !== 'all') {
      result = result.filter((t) => t.status === filterStatus);
    }

    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (t) =>
          t.description.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q)) ||
          t.id.toLowerCase().startsWith(q)
      );
    }

    // Sort: high priority first, then updated_at descending
    result.sort((a, b) => {
      const pOrder: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
      const diff = pOrder[a.priority] - pOrder[b.priority];
      if (diff !== 0) return diff;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });

    return result;
  }, [tasks, filterStatus, searchQuery]);

  // Keep selectedIndex in bounds when list shrinks
  useEffect(() => {
    if (filteredTasks.length === 0) {
      setSelectedIndex(0);
    } else if (selectedIndex >= filteredTasks.length) {
      setSelectedIndex(Math.max(0, filteredTasks.length - 1));
    }
  }, [filteredTasks.length, selectedIndex]);

  // Background Cloud Sync
  const triggerSync = async () => {
    const auth = readAuth();
    if (!auth || !auth.apiUrl || !auth.accessToken) {
      flashNotice('Offline mode (no active cloud session). Run "ziphro login"', 'yellow');
      return;
    }

    const syncPassword = auth.password;
    if (!syncPassword) {
      flashNotice('Sync password missing. Run "ziphro sync --password <pwd>"', 'yellow');
      return;
    }

    setSyncStatus('syncing');
    setSyncDetail('Contacting sync server…');

    try {
      let currentRevision = 1;
      let currentLocalTasks = getAllTasks();

      // Download remote bundle
      const downloadRes = await apiDownloadSync(auth.apiUrl, auth.accessToken);
      if (downloadRes.success && downloadRes.data?.encrypted_blob) {
        try {
          currentRevision = downloadRes.data.revision || 1;
          const decrypted = await decrypt(downloadRes.data.encrypted_blob as any, syncPassword, {
            userId: auth.email,
            revision: currentRevision,
            version: 2,
          });
          const remoteBundle = JSON.parse(decrypted) as TaskBundle;
          if (remoteBundle.tasks && Array.isArray(remoteBundle.tasks)) {
            currentLocalTasks = mergeTasks(currentLocalTasks, remoteBundle.tasks, auth.deviceId);
            replaceTasks(currentLocalTasks);
            reloadTasks();
          }
        } catch {
          // If remote blob cannot be decrypted, proceed with local revision
        }
      }

      const nextRevision = currentRevision + 1;
      const bundle: TaskBundle = {
        tasks: currentLocalTasks,
        schema_version: '2',
        exported_at: new Date().toISOString(),
      };

      const plaintext = JSON.stringify(bundle);
      const blobChecksum = await checksum(plaintext);

      const blob = await encrypt(plaintext, syncPassword, {
        userId: auth.email,
        revision: nextRevision,
        version: 2,
      });

      const uploadRes = await apiUploadSync(
        auth.apiUrl,
        auth.accessToken,
        blob,
        blobChecksum,
        auth.deviceId,
        currentRevision
      );

      if (uploadRes.success) {
        setSyncStatus('synced');
        setSyncDetail(`Rev ${nextRevision}`);
        flashNotice(`✦ Cloud synced · Revision ${nextRevision}`, 'green');
      } else {
        setSyncStatus('error');
        setSyncDetail(uploadRes.error?.message ?? 'Sync failed');
        flashNotice(`Sync warning: ${uploadRes.error?.message ?? 'Upload failed'}`, 'yellow');
      }
    } catch (err) {
      setSyncStatus('error');
      flashNotice(`Sync error: ${(err as Error).message}`, 'red');
    }
  };

  // Keyboard Navigation & Actions
  useInput((input, key) => {
    // ── Mode: VIEW ─────────────────────────────────────────────────────────────
    if (mode === 'view') {
      if (key.ctrl && input === 'c') {
        exit();
        return;
      }

      if (input === 'q' || key.escape) {
        exit();
        return;
      }

      // Up navigation
      if (key.upArrow || input === 'k') {
        if (filteredTasks.length > 0) {
          setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredTasks.length - 1));
        }
        return;
      }

      // Down navigation
      if (key.downArrow || input === 'j') {
        if (filteredTasks.length > 0) {
          setSelectedIndex((prev) => (prev < filteredTasks.length - 1 ? prev + 1 : 0));
        }
        return;
      }

      // Space or Enter: Toggle status
      if (input === ' ' || key.return) {
        const selected = filteredTasks[selectedIndex];
        if (!selected) return;

        const cycle: Record<TaskStatus, TaskStatus> = {
          pending: 'in_progress',
          in_progress: 'completed',
          completed: 'pending',
        };

        const nextStatus = cycle[selected.status] || 'pending';
        const updates: Partial<Task> = {
          status: nextStatus,
          completed_at: nextStatus === 'completed' ? new Date().toISOString() : undefined,
        };

        updateTask(selected.id, updates);
        reloadTasks();
        flashNotice(`✓ Status updated to ${nextStatus.toUpperCase()}`, 'green');
        return;
      }

      // 'a': Open add task mode
      if (input === 'a') {
        setAddDescription('');
        setAddPriority('medium');
        setMode('add');
        return;
      }

      // 'd' or 'x': Delete task
      if (input === 'd' || input === 'x') {
        const selected = filteredTasks[selectedIndex];
        if (selected) {
          setDeleteTarget(selected);
          setMode('confirm_delete');
        }
        return;
      }

      // 'p': Cycle priority
      if (input === 'p') {
        const selected = filteredTasks[selectedIndex];
        if (!selected) return;

        const pCycle: Record<Priority, Priority> = {
          low: 'medium',
          medium: 'high',
          high: 'low',
        };

        const nextP = pCycle[selected.priority] || 'medium';
        updateTask(selected.id, { priority: nextP });
        reloadTasks();
        flashNotice(`Priority set to ${nextP.toUpperCase()}`, 'yellow');
        return;
      }

      // 'f': Cycle status filter
      if (input === 'f') {
        const fCycle: Record<string, TaskStatus | 'all'> = {
          all: 'pending',
          pending: 'in_progress',
          in_progress: 'completed',
          completed: 'all',
        };
        const nextFilter = fCycle[filterStatus] || 'all';
        setFilterStatus(nextFilter);
        setSelectedIndex(0);
        flashNotice(`Filter: ${String(nextFilter).toUpperCase()}`, 'cyan');
        return;
      }

      // '/': Enter search mode
      if (input === '/') {
        setMode('search');
        return;
      }

      // 's': Trigger cloud sync
      if (input === 's') {
        triggerSync();
        return;
      }

      // 'c': Clear search if any
      if (input === 'c' && searchQuery) {
        setSearchQuery('');
        flashNotice('Search query cleared', 'cyan');
        return;
      }
    }

    // ── Mode: ADD ──────────────────────────────────────────────────────────────
    if (mode === 'add') {
      if (key.escape) {
        setMode('view');
        flashNotice('Add task cancelled', 'gray');
        return;
      }

      if (key.tab) {
        const pCycle: Record<Priority, Priority> = {
          low: 'medium',
          medium: 'high',
          high: 'low',
        };
        setAddPriority((prev) => pCycle[prev] || 'medium');
        return;
      }

      if (key.return) {
        if (!addDescription.trim()) {
          setMode('view');
          return;
        }

        const auth = readAuth();
        const deviceId = auth?.deviceId || 'cli-local';
        const newTask: Task = {
          id: randomUUID(),
          description: addDescription.trim(),
          priority: addPriority,
          status: 'pending',
          tags: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          device_id: deviceId,
          vector_clock: { [deviceId]: 1 },
        };

        insertTask(newTask);
        reloadTasks();
        setMode('view');
        flashNotice(`✦ Task created: "${newTask.description.slice(0, 24)}"`, 'green');
        return;
      }

      if (key.backspace || key.delete) {
        setAddDescription((prev) => prev.slice(0, -1));
        return;
      }

      // Append typed printable characters
      if (input && !key.ctrl && !key.meta) {
        setAddDescription((prev) => prev + input);
      }
    }

    // ── Mode: CONFIRM_DELETE ───────────────────────────────────────────────────
    if (mode === 'confirm_delete') {
      if (input === 'y' || input === 'Y') {
        if (deleteTarget) {
          deleteTask(deleteTarget.id);
          reloadTasks();
          flashNotice(`✓ Task "${deleteTarget.description.slice(0, 20)}" deleted`, 'green');
        }
        setDeleteTarget(null);
        setMode('view');
        return;
      }

      if (input === 'n' || input === 'N' || key.escape) {
        setDeleteTarget(null);
        setMode('view');
        flashNotice('Deletion cancelled', 'gray');
        return;
      }
    }

    // ── Mode: SEARCH ───────────────────────────────────────────────────────────
    if (mode === 'search') {
      if (key.escape || key.return) {
        setMode('view');
        return;
      }

      if (key.backspace || key.delete) {
        setSearchQuery((prev) => prev.slice(0, -1));
        return;
      }

      if (input && !key.ctrl && !key.meta) {
        setSearchQuery((prev) => prev + input);
      }
    }
  }, { isActive: Boolean(process.stdin?.isTTY && typeof process.stdin?.setRawMode === 'function') });

  // Calculate live KPI metrics
  const totalCount = tasks.length;
  const pendingCount = tasks.filter((t) => t.status === 'pending').length;
  const inProgressCount = tasks.filter((t) => t.status === 'in_progress').length;
  const completedCount = tasks.filter((t) => t.status === 'completed').length;
  const overdueCount = tasks.filter(isOverdue).length;
  const completionRate = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const authInfo = readAuth();
  const userAccount = authInfo?.email ? authInfo.email.split('@')[0] : 'local';

  return (
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      {/* ── Header ───────────────────────────────────────────────────────────── */}
      <Box justifyContent="space-between" alignItems="center" marginBottom={0}>
        <MiniHeader />
        <Box gap={1}>
          <Box borderStyle="round" borderColor="#3a3a3c" paddingX={1}>
            <Text color="#f54e00" bold>E2E </Text>
            <Text color="#f5f4ef">AES-256-GCM</Text>
          </Box>
          <Box
            borderStyle="round"
            borderColor={syncStatus === 'synced' ? '#22c55e' : syncStatus === 'error' ? '#ef4444' : '#3a3a3c'}
            paddingX={1}
          >
            <Text
              color={
                syncStatus === 'synced'
                  ? '#22c55e'
                  : syncStatus === 'syncing'
                  ? '#06b6d4'
                  : syncStatus === 'error'
                  ? '#ef4444'
                  : '#73726c'
              }
              bold
            >
              {syncStatus === 'syncing' ? '⟳ Syncing' : syncStatus === 'synced' ? '✓ Synced' : syncStatus === 'error' ? '⚠ Error' : '● Ready'}
            </Text>
            {syncDetail && <Text color="#73726c"> ({syncDetail})</Text>}
          </Box>
        </Box>
      </Box>

      {/* ── KPI Metrics Bar ──────────────────────────────────────────────────── */}
      <Box
        borderStyle="round"
        borderColor="#3a3a3c"
        paddingX={1}
        paddingY={0}
        marginBottom={1}
        justifyContent="space-around"
      >
        <Box>
          <Text color="#73726c">USER: </Text>
          <Text color="#f5f4ef" bold>{userAccount}</Text>
        </Box>
        <Text color="#3a3a3c">│</Text>
        <Box>
          <Text color="#73726c">TOTAL: </Text>
          <Text color="#f5f4ef" bold>{totalCount}</Text>
        </Box>
        <Text color="#3a3a3c">│</Text>
        <Box>
          <Text color="#73726c">PENDING: </Text>
          <Text color="#94a3b8" bold>{pendingCount}</Text>
        </Box>
        <Text color="#3a3a3c">│</Text>
        <Box>
          <Text color="#73726c">ACTIVE: </Text>
          <Text color="#06b6d4" bold>{inProgressCount}</Text>
        </Box>
        <Text color="#3a3a3c">│</Text>
        <Box>
          <Text color="#73726c">DONE: </Text>
          <Text color="#22c55e" bold>{completedCount} ({completionRate}%)</Text>
        </Box>
        <Text color="#3a3a3c">│</Text>
        <Box>
          <Text color="#73726c">OVERDUE: </Text>
          <Text color={overdueCount > 0 ? '#ef4444' : '#73726c'} bold>{overdueCount}</Text>
        </Box>
      </Box>

      {/* ── Filter & Search Indicator Bar ────────────────────────────────────── */}
      <Box justifyContent="space-between" marginBottom={0} paddingX={1}>
        <Box gap={1}>
          <Text color="#73726c">Filter: </Text>
          <Text color={filterStatus === 'all' ? '#f54e00' : '#06b6d4'} bold>
            [{String(filterStatus).toUpperCase()}]
          </Text>
          {searchQuery && (
            <>
              <Text color="#73726c"> | Search: </Text>
              <Text color="#eab308">"{searchQuery}"</Text>
              <Text color="#73726c"> (press 'c' to clear)</Text>
            </>
          )}
        </Box>
        {notice && (
          <Box>
            <Text color={notice.color as any} bold>
              {notice.message}
            </Text>
          </Box>
        )}
      </Box>

      {/* ── Contextual Input Modals ─────────────────────────────────────────── */}
      {mode === 'add' && (
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor={BRAND.orange}
          paddingX={2}
          paddingY={1}
          marginBottom={1}
        >
          <Text color={BRAND.orange} bold>
            ✦ New Task Entry
          </Text>
          <Box marginTop={1}>
            <Text color={BRAND.muted}>Description: </Text>
            <Text color={BRAND.white} bold>{addDescription}</Text>
            <Text color={BRAND.orange}>█</Text>
          </Box>
          <Box marginTop={0}>
            <Text color={BRAND.muted}>Priority:    </Text>
            <Text
              color={addPriority === 'high' ? BRAND.error : addPriority === 'medium' ? BRAND.warning : BRAND.success}
              bold
            >
              [{addPriority.toUpperCase()}]
            </Text>
            <Text color={BRAND.muted}> (Press [Tab] to cycle priority)</Text>
          </Box>
          <Box marginTop={1}>
            <Text color={BRAND.muted}>Press </Text>
            <Text color={BRAND.success} bold>[Enter]</Text>
            <Text color={BRAND.muted}> to save · </Text>
            <Text color={BRAND.error} bold>[Esc]</Text>
            <Text color={BRAND.muted}> to cancel</Text>
          </Box>
        </Box>
      )}

      {mode === 'confirm_delete' && deleteTarget && (
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor={BRAND.error}
          paddingX={2}
          paddingY={1}
          marginBottom={1}
        >
          <Text color={BRAND.error} bold>
            ⚠ Confirm Delete
          </Text>
          <Box marginTop={1}>
            <Text color={BRAND.muted}>Are you sure you want to delete task: </Text>
            <Text color={BRAND.white} bold>"{deleteTarget.description}"</Text>
            <Text color={BRAND.muted}> ({deleteTarget.id.slice(0, 8)})?</Text>
          </Box>
          <Box marginTop={1}>
            <Text color={BRAND.success} bold>[y]</Text>
            <Text color={BRAND.white}> Yes, delete · </Text>
            <Text color={BRAND.error} bold>[n / Esc]</Text>
            <Text color={BRAND.white}> Cancel</Text>
          </Box>
        </Box>
      )}

      {mode === 'search' && (
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor={BRAND.warning}
          paddingX={2}
          paddingY={0}
          marginBottom={1}
        >
          <Box>
            <Text color={BRAND.warning} bold>Search Tasks: </Text>
            <Text color={BRAND.white}>{searchQuery}</Text>
            <Text color={BRAND.warning}>█</Text>
          </Box>
          <Text color={BRAND.muted}>Press [Enter] or [Esc] to commit filter</Text>
        </Box>
      )}

      {/* ── Main Task Table ──────────────────────────────────────────────────── */}
      <TaskTable
        tasks={filteredTasks}
        selectedIndex={mode === 'view' ? selectedIndex : undefined}
        terminalWidth={termDimensions.columns}
        maxRows={Math.max(5, termDimensions.rows - 18)}
      />

      {/* ── Bottom Keybindings Bar ───────────────────────────────────────────── */}
      <Box
        marginTop={1}
        borderStyle="round"
        borderColor="#3a3a3c"
        paddingX={1}
        justifyContent="space-between"
      >
        <Text color="#73726c">
          <Text color="#f54e00">[↑↓/jk]</Text> Move ·{' '}
          <Text color="#f54e00">[Space]</Text> Toggle ·{' '}
          <Text color="#f54e00">[a]</Text> Add ·{' '}
          <Text color="#f54e00">[d]</Text> Del ·{' '}
          <Text color="#f54e00">[p]</Text> Priority ·{' '}
          <Text color="#f54e00">[f]</Text> Filter ·{' '}
          <Text color="#f54e00">[/]</Text> Search ·{' '}
          <Text color="#f54e00">[s]</Text> Sync ·{' '}
          <Text color="#f54e00">[q]</Text> Quit
        </Text>
        <Text color="#73726c">
          Ziphro v{CLI_VERSION}
        </Text>
      </Box>
    </Box>
  );
}
