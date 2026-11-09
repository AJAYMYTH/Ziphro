import React, { useEffect, useState } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { requireAuth } from '../lib/auth.js';
import { getTask, updateTask, getAllTasks, clearSyncQueue } from '../lib/storage.js';
import type { TaskBundle } from '../lib/types.js';
import { Spinner } from '../components/Spinner.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { BRAND } from '../lib/theme.js';
import { encrypt, checksum } from '../lib/crypto.js';
import { apiUploadSync } from '../lib/api.js';

interface DoneUIProps {
  id: string;
  note?: string;
}

function DoneUI({ id, note }: DoneUIProps): React.ReactElement {
  const { exit } = useApp();
  const [status, setStatus] = useState<'working' | 'success' | 'error'>('working');
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'offline' | 'failed'>('idle');
  const [syncMessage, setSyncMessage] = useState('');
  const [message, setMessage] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    async function completeTaskAndSync() {
      try {
        const auth = requireAuth();
        const task = getTask(id);
        if (!task) {
          setMessage(`No task found with ID starting with "${id}"`);
          setStatus('error');
          setTimeout(() => exit(new Error('Task not found')), 1200);
          return;
        }

        if (task.status === 'completed') {
          setMessage(`Task is already marked as completed.`);
          setStatus('error');
          setTimeout(() => exit(), 1200);
          return;
        }

        const updated = updateTask(task.id, {
          status: 'completed',
          completed_at: new Date().toISOString(),
          completion_note: note,
        });

        if (updated) {
          setDescription(task.description);
          setMessage(`Task marked complete!`);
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

    completeTaskAndSync();
  }, []);

  return (
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <MiniHeader />

      {status === 'working' && (
        <Spinner label="Updating task…" type="star" color={BRAND.orange} />
      )}

      {status === 'success' && (
        <Box flexDirection="column" marginTop={1}>
          <StarBurst label={message} color={BRAND.success} />
          <Box marginTop={1} flexDirection="column">
            {description && (
              <Box>
                <Text color={BRAND.muted}>  Task: </Text>
                <Text color={BRAND.white} bold>{description}</Text>
              </Box>
            )}
            {note && (
              <Box>
                <Text color={BRAND.muted}>  Note: </Text>
                <Text color={BRAND.orange}>{note}</Text>
              </Box>
            )}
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

export function registerDone(program: Command): void {
  program
    .command('done <id>')
    .alias('-d')
    .description('Mark a task as complete')
    .option('-n, --note <note>', 'Completion note')
    .action(async (id: string, options: Record<string, string>) => {
      const { render } = await import('ink');
      render(React.createElement(DoneUI, { id, note: options.note }));
    });
}



