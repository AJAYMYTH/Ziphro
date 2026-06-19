import React, { useEffect, useState } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import type { Command } from 'commander';
import { requireAuth } from '../lib/auth.js';
import { getTask, deleteTask, getAllTasks, clearSyncQueue } from '../lib/storage.js';
import type { TaskBundle } from '../lib/types.js';
import { Spinner } from '../components/Spinner.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { encrypt, checksum } from '../lib/crypto.js';
import { apiUploadSync } from '../lib/api.js';

interface RemoveUIProps {
  id: string;
  force: boolean;
}

function RemoveUI({ id, force }: RemoveUIProps): React.ReactElement {
  const { exit } = useApp();
  const [stage, setStage] = useState<'confirm' | 'deleting' | 'success' | 'error' | 'cancelled'>('confirm');
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'offline' | 'failed'>('idle');
  const [syncMessage, setSyncMessage] = useState('');
  const [message, setMessage] = useState('');

  const task = getTask(id);

  const performDeleteAndSync = async () => {
    try {
      const auth = requireAuth();
      setStage('deleting');
      const deleted = deleteTask(task!.id);
      if (deleted) {
        setMessage(`Task removed: ${task!.description}`);
        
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
          setStage('success');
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

        setStage('success');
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
      } else {
        setMessage('Failed to delete task.');
        setStage('error');
        setTimeout(() => exit(new Error('Delete failed')), 1200);
      }
    } catch (e) {
      setMessage((e as Error).message);
      setStage('error');
      setTimeout(() => exit(e as Error), 2000);
    }
  };

  useEffect(() => {
    try {
      requireAuth();
    } catch (e) {
      setMessage((e as Error).message);
      setStage('error');
      setTimeout(() => exit(e as Error), 2000);
      return;
    }

    if (!task) {
      setMessage(`No task found with ID starting with "${id}"`);
      setStage('error');
      setTimeout(() => exit(new Error('Task not found')), 1200);
      return;
    }

    if (force) {
      performDeleteAndSync();
    }
  }, []);

  useInput((input) => {
    if (stage !== 'confirm' || !task) return;

    if (input.toLowerCase() === 'y') {
      performDeleteAndSync();
    } else if (input.toLowerCase() === 'n' || input === '') {
      setStage('cancelled');
      setTimeout(() => exit(), 800);
    }
  });

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />

      {!task && stage !== 'error' && (
        <StatusBadge type="error" message={`No task found with ID "${id}"`} />
      )}

      {task && stage === 'confirm' && (
        <Box flexDirection="column">
          <Box marginBottom={1}>
            <Text color="yellow" bold>⚠ </Text>
            <Text color="white">Delete this task?</Text>
          </Box>
          <Box marginBottom={1} paddingX={2} flexDirection="column">
            <Box>
              <Text color="gray">ID:          </Text>
              <Text color="cyan">{task.id.slice(0, 8)}</Text>
            </Box>
            <Box>
              <Text color="gray">Description: </Text>
              <Text color="white">{task.description}</Text>
            </Box>
            <Box>
              <Text color="gray">Status:      </Text>
              <Text color="yellow">{task.status}</Text>
            </Box>
          </Box>
          <Box>
            <Text color="gray">Type </Text>
            <Text color="green" bold>y</Text>
            <Text color="gray"> to confirm or </Text>
            <Text color="red" bold>n</Text>
            <Text color="gray"> to cancel: </Text>
          </Box>
        </Box>
      )}

      {stage === 'deleting' && (
        <Spinner label="Removing task…" type="star" color="cyan" />
      )}

      {stage === 'success' && (
        <Box flexDirection="column">
          <StarBurst label={message} color="cyan" />
          <Box marginTop={1} flexDirection="column">
            <Box>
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
      {stage === 'error' && <StatusBadge type="error" message={message} />}
      {stage === 'cancelled' && (
        <StatusBadge type="info" message="Deletion cancelled." />
      )}
    </Box>
  );
}

export function registerRemove(program: Command): void {
  program
    .command('remove <id>')
    .alias('-r')
    .description('Delete a task')
    .option('--force', 'Skip confirmation prompt', false)
    .action(async (id: string, options: { force: boolean }) => {
      const { render } = await import('ink');
      render(React.createElement(RemoveUI, { id, force: options.force }));
    });
}



