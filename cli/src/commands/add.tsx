import React, { useEffect, useState } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { randomUUID } from 'node:crypto';
import { requireAuth } from '../lib/auth.js';
import { insertTask, getAllTasks, clearSyncQueue } from '../lib/storage.js';
import type { Task, Priority, TaskBundle } from '../lib/types.js';
import { Spinner } from '../components/Spinner.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { BRAND } from '../lib/theme.js';
import { encrypt, checksum } from '../lib/crypto.js';
import { apiUploadSync } from '../lib/api.js';

interface AddUIProps {
  description: string;
  priority: Priority;
  due?: string;
  tags: string[];
}

function AddUI({
  description,
  priority,
  due,
  tags,
}: AddUIProps): React.ReactElement {
  const { exit } = useApp();
  const [status, setStatus] = useState<'working' | 'success' | 'error'>('working');
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'offline' | 'failed'>('idle');
  const [syncMessage, setSyncMessage] = useState('');
  const [taskId, setTaskId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function createTaskAndSync() {
      try {
        const auth = requireAuth();
        const task: Task = {
          id: randomUUID(),
          description,
          priority,
          status: 'pending',
          tags,
          due_date: due,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          device_id: auth.deviceId,
          vector_clock: { [auth.deviceId]: 1 },
        };

        insertTask(task);
        setTaskId(task.id.slice(0, 8));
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
          setSyncMessage('Encryption password required. Run "ziphro sync --password <pwd>".');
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
      } catch (e) {
        setErrorMsg((e as Error).message);
        setStatus('error');
        setTimeout(() => exit(e as Error), 2000);
      }
    }

    createTaskAndSync();
  }, []);

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />

      {status === 'working' && (
        <Spinner label="Creating task…" type="star" color={BRAND.orange} />
      )}

      {status === 'success' && (
        <Box flexDirection="column">
          <StarBurst label={`Task created! ID: ${taskId}`} color={BRAND.orange} />
          <Box marginTop={1} flexDirection="column">
            <Box>
              <Text color={BRAND.muted}>  Description: </Text>
              <Text color={BRAND.white} bold>{description}</Text>
            </Box>
            <Box>
              <Text color={BRAND.muted}>  Priority:    </Text>
              <Text
                color={
                  priority === 'high'
                    ? BRAND.error
                    : priority === 'medium'
                      ? BRAND.warning
                      : BRAND.success
                }
                bold
              >
                {priority.toUpperCase()}
              </Text>
            </Box>
            {due && (
              <Box>
                <Text color={BRAND.muted}>  Due date:    </Text>
                <Text color={BRAND.orange}>{due}</Text>
              </Box>
            )}
            {tags.length > 0 && (
              <Box>
                <Text color={BRAND.muted}>  Tags:        </Text>
                <Text color={BRAND.tag}>{tags.map(t => `#${t}`).join(' ')}</Text>
              </Box>
            )}
            <Box marginTop={1}>
              <Text color={BRAND.muted}>  Sync:        </Text>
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
        <StatusBadge type="error" message={errorMsg} />
      )}
    </Box>
  );
}

export function registerAdd(program: Command): void {
  program
    .command('add [description]')
    .alias('-a')
    .description('Create a new task')
    .option('-p, --priority <level>', 'Priority: high | medium | low', 'medium')
    .option('-d, --due <datetime>', 'Due date (ISO 8601 or YYYY-MM-DD)')
    .option('-t, --tags <tags>', 'Comma-separated tags')
    .action(async (description: string | undefined, options: Record<string, string>) => {
      if (!description) {
        console.error('✗ Description is required. Usage: ziphro add "description"');
        process.exit(1);
      }

      const priority = (['high', 'medium', 'low'].includes(options.priority)
        ? options.priority
        : 'medium') as Priority;

      const tags = options.tags
        ? options.tags.split(',').map((t: string) => t.trim()).filter(Boolean)
        : [];

      const { render } = await import('ink');
      render(
        React.createElement(AddUI, {
          description,
          priority,
          due: options.due,
          tags,
        }),
      );
    });
}



