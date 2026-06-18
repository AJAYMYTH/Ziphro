import React, { useState, useEffect } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { getAllTasks, clearSyncQueue, getLastSyncedAt } from '../lib/storage.js';
import { requireAuth } from '../lib/auth.js';
import { encrypt, checksum } from '../lib/crypto.js';
import { apiUploadSync, apiDownloadSync } from '../lib/api.js';
import type { TaskBundle } from '../lib/types.js';
import { Spinner } from '../components/Spinner.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';

interface SyncUIProps {
  dryRun: boolean;
  password?: string;
}

function SyncUI({ dryRun, password }: SyncUIProps): React.ReactElement {
  const { exit } = useApp();
  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'dry-run' | 'offline'>('loading');
  const [message, setMessage] = useState('');
  const [details, setDetails] = useState<string[]>([]);

  useEffect(() => {
    async function doSync() {
      try {
        const auth = requireAuth();
        const tasks = getAllTasks();

        const bundle: TaskBundle = {
          tasks,
          schema_version: '1',
          exported_at: new Date().toISOString(),
        };

        const plaintext = JSON.stringify(bundle);
        const blobChecksum = checksum(plaintext);

        if (dryRun) {
          const lastSync = getLastSyncedAt();
          setDetails([
            `Tasks to sync: ${tasks.length}`,
            `Checksum: ${blobChecksum.slice(0, 16)}…`,
            `Last synced: ${lastSync ?? 'never'}`,
            `API endpoint: ${auth.apiUrl}/sync/upload`,
            '(dry-run: no changes made)',
          ]);
          setStatus('dry-run');
          setTimeout(() => exit(), 100);
          return;
        }

        const syncPassword = password || auth.password;

        if (!syncPassword) {
          setMessage('Encryption password required. Use --password flag or configure it.');
          setStatus('error');
          setTimeout(() => exit(new Error('Password required')), 1200);
          return;
        }

        // Encrypt and upload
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
          setMessage(`Synced ${tasks.length} task${tasks.length !== 1 ? 's' : ''} to cloud`);
          setDetails([
            `Encrypted with AES-256-GCM`,
            `Checksum: ${blobChecksum.slice(0, 16)}…`,
          ]);
          setStatus('success');
          setTimeout(() => exit(), 1500);
        } else if (res.error?.code === 'NETWORK_ERROR') {
          setMessage('System is offline. Sync is queued!');
          setDetails([
            'Tasks stored locally in cache (tasks.json) at zero cost',
            `Sync queue contains ${tasks.length} pending task(s)`,
            'Will upload to cloud & Google Drive once internet is restored.'
          ]);
          setStatus('offline');
          setTimeout(() => exit(), 3000);
        } else {
          setMessage(res.error?.message ?? 'Sync failed');
          setStatus('error');
          setTimeout(() => exit(new Error(res.error?.message)), 1200);
        }
      } catch (e) {
        setMessage((e as Error).message);
        setStatus('error');
        setTimeout(() => exit(e as Error), 1200);
      }
    }

    doSync();
  }, []);

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />
      <Box marginTop={1} flexDirection="column">
        {status === 'loading' && (
          <Spinner label="Syncing to cloud (E2E encrypted)…" type="orbit" color="magenta" />
        )}
        {status === 'success' && (
          <>
            <StarBurst label={message} color="cyan" />
            {details.map((d) => (
              <Box key={d}>
                <Text color="gray">  · </Text>
                <Text color="gray" dimColor>{d}</Text>
              </Box>
            ))}
          </>
        )}
        {status === 'error' && <StatusBadge type="error" message={message} />}
        {status === 'offline' && (
          <Box flexDirection="column">
            <StatusBadge type="warn" message={message} />
            {details.map((d) => (
              <Box key={d}>
                <Text color="gray">  · </Text>
                <Text color="yellow" dimColor>{d}</Text>
              </Box>
            ))}
          </Box>
        )}
        {status === 'dry-run' && (
          <Box flexDirection="column">
            <StatusBadge type="info" message="Dry run — sync preview:" />
            {details.map((d) => (
              <Box key={d}>
                <Text color="gray">  · </Text>
                <Text color="cyan" dimColor>{d}</Text>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    </Box>
  );
}

export function registerSync(program: Command): void {
  program
    .command('sync')
    .description('Sync tasks with cloud (E2E encrypted)')
    .option('--dry-run', 'Preview what would be synced without making changes', false)
    .option('--password <password>', 'Master password for encryption')
    .action(async (options: { dryRun: boolean; password?: string }) => {
      const { render } = await import('ink');
      render(React.createElement(SyncUI, { dryRun: options.dryRun, password: options.password }));
    });
}



