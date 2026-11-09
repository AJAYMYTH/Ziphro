import React, { useEffect, useState } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import type { Command } from 'commander';
import { requireAuth } from '../lib/auth.js';
import { getTask, deleteTask, getAllTasks, clearSyncQueue } from '../lib/storage.js';
import type { TaskBundle } from '../lib/types.js';
import { Spinner } from '../components/Spinner.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { BRAND } from '../lib/theme.js';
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
        const blobChecksum = await checksum(plaintext);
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
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <MiniHeader />

      {!task && stage !== 'error' && (
        <Box marginTop={1}>
          <StatusBadge type="error" message={`No task found with ID "${id}"`} />
        </Box>
      )}

      {task && stage === 'confirm' && (
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor={BRAND.border}
          paddingX={2}
          paddingY={1}
          marginTop={1}
        >
          <Box marginBottom={1}>
            <Text color={BRAND.warning} bold>⚠ </Text>
            <Text color={BRAND.white} bold>Delete this task?</Text>
          </Box>
          <Box marginBottom={1} paddingX={1} flexDirection="column">
            <Box>
              <Text color={BRAND.muted}>ID:          </Text>
              <Text color={BRAND.orange} bold>{task.id.slice(0, 8)}</Text>
            </Box>
            <Box>
              <Text color={BRAND.muted}>Description: </Text>
              <Text color={BRAND.white}>{task.description}</Text>
            </Box>
            <Box>
              <Text color={BRAND.muted}>Status:      </Text>
              <Text color={task.status === 'completed' ? BRAND.success : BRAND.warning}>{task.status}</Text>
            </Box>
          </Box>
          <Box>
            <Text color={BRAND.muted}>Type </Text>
            <Text color={BRAND.success} bold>[y]</Text>
            <Text color={BRAND.muted}> to confirm or </Text>
            <Text color={BRAND.error} bold>[n / Esc]</Text>
            <Text color={BRAND.muted}> to cancel</Text>
          </Box>
        </Box>
      )}

      {stage === 'deleting' && (
        <Box marginTop={1}>
          <Spinner label="Removing task…" type="star" color={BRAND.orange} />
        </Box>
      )}

      {stage === 'success' && (
        <Box flexDirection="column" marginTop={1}>
          <StarBurst label={message} color={BRAND.orange} />
          <Box marginTop={1} flexDirection="column">
            <Box>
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



