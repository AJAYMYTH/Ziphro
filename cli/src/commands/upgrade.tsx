import React, { useState, useEffect } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { exec } from 'child_process';
import { Spinner } from '../components/Spinner.js';
import { StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { CLI_VERSION } from '../lib/version.js';
import { BRAND } from '../lib/theme.js';

interface UpgradeUIProps {
  target?: string;
}

interface PackageStatus {
  name: string;
  pkgName: string;
  current: string;
  latest: string;
  status: 'checking' | 'upgrading' | 'success' | 'up-to-date' | 'error' | 'not-installed';
  errorMsg: string;
}

function isOutdated(current: string, latest: string): boolean {
  if (!current) return true;
  const cParts = current.replace(/^v/, '').split('.').map(Number);
  const lParts = latest.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const c = cParts[i] ?? 0;
    const l = lParts[i] ?? 0;
    if (l > c) return true;
    if (c > l) return false;
  }
  return false;
}

function UpgradeUI({ target }: UpgradeUIProps): React.ReactElement {
  const { exit } = useApp();
  const shouldUpgradeCli = !target || target.toLowerCase() === 'cli';
  const shouldUpgradeMcp = !target || target.toLowerCase() === 'mcp';

  const [cliState, setCliState] = useState<PackageStatus>({
    name: 'TaskAir CLI',
    pkgName: 'taskair-cli',
    current: CLI_VERSION,
    latest: '',
    status: shouldUpgradeCli ? 'checking' : 'up-to-date',
    errorMsg: '',
  });

  const [mcpState, setMcpState] = useState<PackageStatus>({
    name: 'TaskAir MCP Server',
    pkgName: 'taskair-mcp',
    current: '',
    latest: '',
    status: shouldUpgradeMcp ? 'checking' : 'up-to-date',
    errorMsg: '',
  });

  useEffect(() => {
    async function checkAndUpgrade() {
      const tasks: Promise<void>[] = [];

      // 1. Check current global MCP version if targeted
      let mcpCurrent = '';
      if (shouldUpgradeMcp) {
        mcpCurrent = await new Promise<string>((resolve) => {
          exec('npm list -g taskair-mcp --json', (err, stdout) => {
            if (err) {
              resolve('');
              return;
            }
            try {
              const data = JSON.parse(stdout);
              resolve(data.dependencies?.['taskair-mcp']?.version || '');
            } catch {
              resolve('');
            }
          });
        });
      }

      // 2. Query NPM registry for CLI latest version
      let cliLatest = '';
      if (shouldUpgradeCli) {
        try {
          const res = await fetch('https://registry.npmjs.org/taskair-cli/latest', {
            signal: AbortSignal.timeout(5000),
          });
          if (res.ok) {
            const data = await res.json();
            cliLatest = data.version || '';
          }
        } catch {
          cliLatest = '';
        }
      }

      // 3. Query NPM registry for MCP latest version
      let mcpLatest = '';
      if (shouldUpgradeMcp) {
        try {
          const res = await fetch('https://registry.npmjs.org/taskair-mcp/latest', {
            signal: AbortSignal.timeout(5000),
          });
          if (res.ok) {
            const data = await res.json();
            mcpLatest = data.version || '';
          }
        } catch {
          mcpLatest = '';
        }
      }

      // 4. Upgrade CLI
      if (shouldUpgradeCli) {
        if (!cliLatest) {
          setCliState(prev => ({
            ...prev,
            status: 'error',
            errorMsg: 'Could not fetch latest version from registry.'
          }));
        } else {
          setCliState(prev => ({ ...prev, latest: cliLatest }));
          if (isOutdated(CLI_VERSION, cliLatest)) {
            setCliState(prev => ({ ...prev, status: 'upgrading' }));
            tasks.push(new Promise<void>((resolve) => {
              exec('npm install -g taskair-cli', (error, stdout, stderr) => {
                if (error) {
                  setCliState(prev => ({
                    ...prev,
                    status: 'error',
                    errorMsg: error.message || stderr || 'Failed to install updates'
                  }));
                } else {
                  setCliState(prev => ({ ...prev, status: 'success' }));
                }
                resolve();
              });
            }));
          } else {
            setCliState(prev => ({ ...prev, status: 'up-to-date' }));
          }
        }
      }

      // 5. Upgrade MCP
      if (shouldUpgradeMcp) {
        if (!mcpLatest) {
          setMcpState(prev => ({
            ...prev,
            status: 'error',
            errorMsg: 'Could not fetch latest version from registry.'
          }));
        } else {
          setMcpState(prev => ({ ...prev, latest: mcpLatest, current: mcpCurrent }));
          const isMcpInstalled = !!mcpCurrent;
          
          if (!isMcpInstalled) {
            // If they explicitly asked for MCP, install it. Otherwise mark as not-installed
            if (target === 'mcp') {
              setMcpState(prev => ({ ...prev, status: 'upgrading' }));
              tasks.push(new Promise<void>((resolve) => {
                exec('npm install -g taskair-mcp', (error, stdout, stderr) => {
                  if (error) {
                    setMcpState(prev => ({
                      ...prev,
                      status: 'error',
                      errorMsg: error.message || stderr || 'Failed to install'
                    }));
                  } else {
                    setMcpState(prev => ({ ...prev, status: 'success' }));
                  }
                  resolve();
                });
              }));
            } else {
              setMcpState(prev => ({ ...prev, status: 'not-installed' }));
            }
          } else if (isOutdated(mcpCurrent, mcpLatest)) {
            setMcpState(prev => ({ ...prev, status: 'upgrading' }));
            tasks.push(new Promise<void>((resolve) => {
              exec('npm install -g taskair-mcp', (error, stdout, stderr) => {
                if (error) {
                  setMcpState(prev => ({
                    ...prev,
                    status: 'error',
                    errorMsg: error.message || stderr || 'Failed to install updates'
                  }));
                } else {
                  setMcpState(prev => ({ ...prev, status: 'success' }));
                }
                resolve();
              });
            }));
          } else {
            setMcpState(prev => ({ ...prev, status: 'up-to-date' }));
          }
        }
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
      setTimeout(() => exit(), 2500);
    }

    checkAndUpgrade();
  }, []);

  return (
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <MiniHeader />

      <Box flexDirection="column" borderStyle="round" borderColor={BRAND.border} paddingX={2} paddingY={1} marginTop={1}>
        <Box marginBottom={1}>
          <Text color={BRAND.orange} bold>✦ TaskAir Upgrade</Text>
        </Box>

        {/* CLI status */}
        {shouldUpgradeCli && (
          <Box flexDirection="column" marginBottom={1}>
            <Text bold color="white">TaskAir CLI:</Text>
            {cliState.status === 'checking' && (
              <Spinner label={`Checking latest version... (Current: v${CLI_VERSION})`} type="orbit" />
            )}
            {cliState.status === 'upgrading' && (
              <Spinner label={`Upgrading globally: v${CLI_VERSION} → v${cliState.latest}...`} type="star" color="yellow" />
            )}
            {cliState.status === 'success' && (
              <Text color="green">✓ Successfully upgraded to v{cliState.latest}!</Text>
            )}
            {cliState.status === 'up-to-date' && (
              <Text color="gray">✓ Already up to date (v{CLI_VERSION})</Text>
            )}
            {cliState.status === 'error' && (
              <Box flexDirection="column">
                <Text color="red">✗ Upgrade failed: {cliState.errorMsg}</Text>
                <Text color="gray" dimColor>Run manually: npm install -g taskair-cli</Text>
              </Box>
            )}
          </Box>
        )}

        {/* MCP status */}
        {shouldUpgradeMcp && (
          <Box flexDirection="column">
            <Text bold color="white">TaskAir MCP Server:</Text>
            {mcpState.status === 'checking' && (
              <Spinner label={`Checking latest version... (Current: ${mcpState.current ? 'v' + mcpState.current : 'not installed'})`} type="orbit" />
            )}
            {mcpState.status === 'upgrading' && (
              <Spinner label={`Upgrading globally: ${mcpState.current ? 'v' + mcpState.current : 'installing'} → v${mcpState.latest}...`} type="star" color="yellow" />
            )}
            {mcpState.status === 'success' && (
              <Text color="green">✓ Successfully upgraded to v{mcpState.latest}!</Text>
            )}
            {mcpState.status === 'up-to-date' && (
              <Text color="gray">✓ Already up to date (v{mcpState.current})</Text>
            )}
            {mcpState.status === 'not-installed' && (
              <Box flexDirection="column">
                <Text color="yellow">☁ Not installed globally.</Text>
                <Text color="gray" dimColor>Install manually: npm install -g taskair-mcp</Text>
                <Text color="gray" dimColor>Or install now with: taskair upgrade mcp</Text>
              </Box>
            )}
            {mcpState.status === 'error' && (
              <Box flexDirection="column">
                <Text color="red">✗ Upgrade failed: {mcpState.errorMsg}</Text>
                <Text color="gray" dimColor>Run manually: npm install -g taskair-mcp</Text>
              </Box>
            )}
          </Box>
        )}
      </Box>
    </Box>
  );
}

export function registerUpgrade(program: Command): void {
  program
    .command('upgrade [target]')
    .description('Upgrade TaskAir CLI and MCP Server. Target can be "cli", "mcp", or omitted to upgrade both.')
    .action(async (target?: string) => {
      const { render } = await import('ink');
      render(React.createElement(UpgradeUI, { target }));
    });
}
