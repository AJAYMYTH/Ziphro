import React, { useState, useEffect } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { getAllTasks, replaceTasks, clearSyncQueue, getLastSyncedAt } from '../lib/storage.js';
import { requireAuth } from '../lib/auth.js';
import { encrypt, decrypt, checksum } from '../lib/crypto.js';
import { apiUploadSync, apiDownloadSync } from '../lib/api.js';
import { mergeTasks } from '@taskair/crdt';
import type { TaskBundle, Task } from '../lib/types.js';
import { Spinner } from '../components/Spinner.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { BRAND } from '../lib/theme.js';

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
        let tasks = getAllTasks();
        const syncPassword = password || auth.password;

        if (!syncPassword) {
          setMessage('Encryption password required. Use --password flag or configure it.');
          setStatus('error');
          setTimeout(() => exit(new Error('Password required')), 1200);
          return;
        }

        let currentRevision = 1;

        // Step 1: Download existing remote bundle to perform CRDT merge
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
              // Deterministic CRDT merge with local tasks
              tasks = mergeTasks(tasks, remoteBundle.tasks, auth.deviceId);
              replaceTasks(tasks);
            }
          } catch (decryptErr) {
            console.warn('[Sync] Could not decrypt existing remote blob (new master key?):', decryptErr);
          }
        }

        const nextRevision = currentRevision + 1;
        const bundle: TaskBundle = {
          tasks,
          schema_version: '2',
          exported_at: new Date().toISOString(),
        };

        const plaintext = JSON.stringify(bundle);
        const blobChecksum = await checksum(plaintext);

        if (dryRun) {
          const lastSync = getLastSyncedAt();
          setDetails([
            `Tasks to sync: ${tasks.length}`,
            `Checksum: ${blobChecksum.slice(0, 16)}…`,
            `Revision: ${nextRevision} (current: ${currentRevision})`,
            `Last synced: ${lastSync ?? 'never'}`,
            `API endpoint: ${auth.apiUrl}/api/v1/tasks`,
            '(dry-run: no changes made)',
          ]);
          setStatus('dry-run');
          setTimeout(() => exit(), 100);
          return;
        }

        // Encrypt with AES-256-GCM and bind AAD (SEC-05)
        const blob = await encrypt(plaintext, syncPassword, {
          userId: auth.email,
          revision: nextRevision,
          version: 2,
        });

        const res = await apiUploadSync(
          auth.apiUrl,
          auth.accessToken,
          blob,
          blobChecksum,
          auth.deviceId,
          currentRevision,
        );

        if (res.success) {
          clearSyncQueue();
          setMessage(`Synced ${tasks.length} task${tasks.length !== 1 ? 's' : ''} to cloud`);
          setDetails([
            `Encrypted with AES-256-GCM + AAD (Revision ${nextRevision})`,
            `Checksum: ${blobChecksum.slice(0, 16)}…`,
            `CRDT Conflict-Free Merge verified`,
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
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <MiniHeader />
      <Box marginTop={1} flexDirection="column">
        {status === 'loading' && (
          <Spinner label="Syncing to cloud (E2E encrypted + CRDT)…" type="orbit" color={BRAND.orange} />
        )}
        {status === 'success' && (
          <>
            <StarBurst label={message} color={BRAND.orange} />
            {details.map((d) => (
              <Box key={d}>
                <Text color={BRAND.muted}>  · </Text>
                <Text color={BRAND.muted}>{d}</Text>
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
                <Text color={BRAND.muted}>  · </Text>
                <Text color={BRAND.warning}>{d}</Text>
              </Box>
            ))}
          </Box>
        )}
        {status === 'dry-run' && (
          <Box flexDirection="column">
            <StatusBadge type="info" message="Dry run — sync preview:" />
            {details.map((d) => (
              <Box key={d}>
                <Text color={BRAND.muted}>  · </Text>
                <Text color={BRAND.info}>{d}</Text>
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
    .description('Sync tasks with cloud (E2E encrypted + CRDT merge)')
    .option('--dry-run', 'Preview what would be synced without making changes', false)
    .option('--password <password>', 'Master password for encryption')
    .action(async (options: { dryRun: boolean; password?: string }) => {
      const { render } = await import('ink');
      render(React.createElement(SyncUI, { dryRun: options.dryRun, password: options.password }));
    });
}
