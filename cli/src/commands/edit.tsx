import React, { useState, useEffect } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { requireAuth } from '../lib/auth.js';
import { getTask, updateTask, getAllTasks, clearSyncQueue } from '../lib/storage.js';
import type { Task, Priority, TaskStatus, TaskBundle } from '../lib/types.js';
import { Spinner } from '../components/Spinner.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { BRAND } from '../lib/theme.js';
import { encrypt, checksum } from '../lib/crypto.js';
import { apiUploadSync } from '../lib/api.js';

interface EditUIProps {
  id: string;
  updates: Partial<{
    description: string;
    priority: Priority;
    status: TaskStatus;
    due: string;
    tags: string;
    note: string;
  }>;
}

function EditUI({ id, updates }: EditUIProps): React.ReactElement {
  const { exit } = useApp();
  const [status, setStatus] = useState<'working' | 'success' | 'error'>('working');
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'offline' | 'failed'>('idle');
  const [syncMessage, setSyncMessage] = useState('');
  const [message, setMessage] = useState('');
  const [changes, setChanges] = useState<string[]>([]);

  useEffect(() => {
    async function editTaskAndSync() {
      try {
        const auth = requireAuth();
        const task = getTask(id);
        if (!task) {
          setMessage(`No task found with ID starting with "${id}"`);
          setStatus('error');
          setTimeout(() => exit(new Error('Task not found')), 1200);
          return;
        }

        const taskUpdates: Partial<Task> = {};
        const changesLog: string[] = [];

        if (updates.description) {
          taskUpdates.description = updates.description;
          changesLog.push(`description → "${updates.description}"`);
        }
        if (updates.priority) {
          taskUpdates.priority = updates.priority;
          changesLog.push(`priority → ${updates.priority}`);
        }
        if (updates.status) {
          taskUpdates.status = updates.status;
          if (updates.status === 'completed') {
            taskUpdates.completed_at = new Date().toISOString();
          }
          changesLog.push(`status → ${updates.status}`);
        }
        if (updates.due) {
          taskUpdates.due_date = updates.due;
          changesLog.push(`due date → ${updates.due}`);
        }
        if (updates.tags) {
          taskUpdates.tags = updates.tags.split(',').map((t) => t.trim());
          changesLog.push(`tags → [${taskUpdates.tags.join(', ')}]`);
        }
        if (updates.note) {
          taskUpdates.completion_note = updates.note;
          changesLog.push(`note → "${updates.note}"`);
        }

        if (changesLog.length === 0) {
          setMessage('No changes specified. Use options like --description, --priority, etc.');
          setStatus('error');
          setTimeout(() => exit(), 1200);
          return;
        }

        const updated = updateTask(task.id, taskUpdates);
        if (updated) {
          setChanges(changesLog);
          setMessage(`Task ${task.id.slice(0, 8)} updated!`);
          setStatus('success');

          // Trigger auto-sync
          setSyncStatus('syncing');

          const tasks = getAllTasks();
          const bundle: TaskBundle = {
            tasks,
            schema_version: '1',
            exported_at: new Date().toISOString(),
          };

          const plaintext = JSON.stringify(bundle);
          const blobChecksum = await checksum(plaintext);
          const syncPassword = auth.password;

          if (!syncPassword) {
            setSyncStatus('failed');
            setSyncMessage('Encryption password required. Run "taskair sync --password <pwd>".');
            setTimeout(() => exit(), 3000);
            return;
          }

          const blob = encrypt(plaintext, syncPassword);
          const res = await apiUploadSync(
            auth.apiUrl,
            auth.accessToken,
            blob,
            blobChecksum,
            auth.deviceId,
          );

          if (res.success) {
            clearSyncQueue();
            setSyncStatus('synced');
            setTimeout(() => exit(), 2000);
          } else if (res.error?.code === 'NETWORK_ERROR') {
            setSyncStatus('offline');
            setTimeout(() => exit(), 2500);
          } else {
            setSyncStatus('failed');
            setSyncMessage(res.error?.message ?? 'Sync failed');
            setTimeout(() => exit(), 3500);
          }
        }
      } catch (e) {
        setMessage((e as Error).message);
        setStatus('error');
        setTimeout(() => exit(e as Error), 2000);
      }
    }

    editTaskAndSync();
  }, []);

  return (
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <MiniHeader />

      {status === 'working' && (
        <Spinner label="Updating task…" type="star" color={BRAND.orange} />
      )}

      {status === 'success' && (
        <Box flexDirection="column" marginTop={1}>
          <StarBurst label={message} color={BRAND.orange} />
          <Box marginTop={1} flexDirection="column">
            {changes.map((c) => (
              <Box key={c} marginTop={0}>
                <Text color={BRAND.muted}>  ↳ </Text>
                <Text color={BRAND.white}>{c}</Text>
              </Box>
            ))}
            <Box marginTop={1}>
              <Text color={BRAND.muted}>  Sync: </Text>
              {syncStatus === 'syncing' && (
                <Text color={BRAND.orange}>Syncing to cloud (E2E encrypted)...</Text>
              )}
              {syncStatus === 'synced' && (
                <Text color={BRAND.success}>✓ Synced to cloud</Text>
              )}
              {syncStatus === 'offline' && (
                <Text color={BRAND.warning}>☁ Offline (queued locally)</Text>
              )}
              {syncStatus === 'failed' && (
                <Text color={BRAND.error}>✗ {syncMessage}</Text>
              )}
            </Box>
          </Box>
        </Box>
      )}

      {status === 'error' && (
        <Box marginTop={1}>
          <StatusBadge type="error" message={message} />
        </Box>
      )}
    </Box>
  );
}

export function registerEdit(program: Command): void {
  program
    .command('edit <id>')
    .alias('-e')
    .description('Update one or more fields of a task')
    .option('--description <text>', 'New description')
    .option('--priority <level>', 'New priority: high | medium | low')
    .option('--status <status>', 'New status: pending | in_progress | completed')
    .option('--due <datetime>', 'New due date')
    .option('--tags <tags>', 'New comma-separated tags')
    .option('--note <note>', 'Add a completion note')
    .action(async (id: string, options: Record<string, string>) => {
      const { render } = await import('ink');
      render(React.createElement(EditUI, { id, updates: options as any }));
    });
}



