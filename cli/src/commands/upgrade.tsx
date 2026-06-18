import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import type { Command } from 'commander';
import { exec } from 'child_process';
import { Spinner } from '../components/Spinner.js';
import { StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { CLI_VERSION } from '../lib/version.js';

function isOutdated(current: string, latest: string): boolean {
  const cParts = current.split('.').map(Number);
  const lParts = latest.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const c = cParts[i] ?? 0;
    const l = lParts[i] ?? 0;
    if (l > c) return true;
    if (c > l) return false;
  }
  return false;
}

function UpgradeUI(): React.ReactElement {
  const [status, setStatus] = useState<'checking' | 'upgrading' | 'success' | 'up-to-date' | 'error'>('checking');
  const [latestVersion, setLatestVersion] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function checkAndUpgrade() {
      try {
        const res = await fetch('https://registry.npmjs.org/taskair-cli/latest', {
          signal: AbortSignal.timeout(5000), // 5s timeout
        });
        if (!res.ok) {
          throw new Error(`Failed to fetch latest version from npm registry. Status: ${res.status}`);
        }
        const data = await res.json();
        const latest = data.version || '1.0.4';
        setLatestVersion(latest);

        if (isOutdated(CLI_VERSION, latest)) {
          setStatus('upgrading');
          // Perform global upgrade
          exec('npm install -g taskair-cli', (error, stdout, stderr) => {
            if (error) {
              setErrorMsg(error.message || stderr || 'Failed to install update');
              setStatus('error');
            } else {
              setStatus('success');
            }
          });
        } else {
          setStatus('up-to-date');
        }
      } catch (err: any) {
        setErrorMsg(err.message || 'Network error checking for updates.');
        setStatus('error');
      }
    }

    checkAndUpgrade();
  }, []);

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />

      <Box flexDirection="column" borderStyle="round" borderColor="#7B61FF" paddingX={2} paddingY={1} marginTop={1}>
        <Box marginBottom={1}>
          <Text color="cyan" bold>✦ TaskAir Upgrade</Text>
        </Box>

        {status === 'checking' && (
          <Spinner label={`Checking npm registry for updates... (Current: v${CLI_VERSION})`} type="orbit" />
        )}

        {status === 'upgrading' && (
          <Box flexDirection="column">
            <Text color="yellow" bold>✦ New version detected: v{CLI_VERSION} → v{latestVersion}</Text>
            <Box marginTop={1}>
              <Spinner label="Upgrading globally via npm install -g taskair-cli..." type="star" color="yellow" />
            </Box>
          </Box>
        )}

        {status === 'success' && (
          <Box flexDirection="column">
            <StatusBadge type="success" message={`TaskAir CLI successfully upgraded to v${latestVersion}!`} />
            <Box marginTop={1}>
              <Text color="gray">You are now running the latest space-grade build.</Text>
            </Box>
          </Box>
        )}

        {status === 'up-to-date' && (
          <Box flexDirection="column">
            <StatusBadge type="success" message={`TaskAir CLI is already up to date (v${CLI_VERSION}).`} />
            <Box marginTop={1}>
              <Text color="gray">No upgrade required at this time. Blast off! 🚀</Text>
            </Box>
          </Box>
        )}

        {status === 'error' && (
          <Box flexDirection="column">
            <StatusBadge type="error" message={`Upgrade failed: ${errorMsg}`} />
            <Box marginTop={1} flexDirection="column">
              <Text color="gray">You can try upgrading manually by running:</Text>
              <Text color="cyan" bold>  npm install -g taskair-cli</Text>
              <Text color="gray" marginTop={1}>If permission errors occur, run with administrative rights (sudo).</Text>
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  );
}

export function registerUpgrade(program: Command): void {
  program
    .command('upgrade')
    .description('Upgrade TaskAir CLI to the latest version')
    .action(async () => {
      const { render } = await import('ink');
      render(React.createElement(UpgradeUI));
    });
}
