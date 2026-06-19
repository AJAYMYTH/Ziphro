import React, { useEffect, useState } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { requireAuth } from '../lib/auth.js';
import { getTask, updateTask, getAllTasks, clearSyncQueue } from '../lib/storage.js';
import type { TaskBundle } from '../lib/types.js';
import { Spinner } from '../components/Spinner.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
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
          const blobChecksum = checksum(plaintext);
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
    <Box flexDirection="column" padding={1}>
      <MiniHeader />

      {status === 'working' && (
        <Spinner label="Updating task…" type="star" color="green" />
      )}

      {status === 'success' && (
        <Box flexDirection="column">
          <StarBurst label={message} color="green" />
          <Box marginTop={1} flexDirection="column">
            {description && (
              <Box>
                <Text color="gray">  Task: </Text>
                <Text color="white">{description}</Text>
              </Box>
            )}
            {note && (
              <Box>
                <Text color="gray">  Note: </Text>
                <Text color="cyan">{note}</Text>
              </Box>
            )}
            <Box marginTop={1}>
              <Text color="gray">  Sync: </Text>
              {syncStatus === 'syncing' && (
                <Text color="magenta">Syncing to cloud (E2E encrypted)...</Text>
              )}
              {syncStatus === 'synced' && (
                <Text color="green">✓ Synced to cloud</Text>
              )}
              {syncStatus === 'offline' && (
                <Text color="yellow">☁ Offline (queued locally)</Text>
              )}
              {syncStatus === 'failed' && (
                <Text color="red">✗ {syncMessage}</Text>
              )}
            </Box>
          </Box>
        </Box>
      )}

      {status === 'error' && (
        <StatusBadge type="error" message={message} />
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



