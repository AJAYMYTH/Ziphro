import React, { useState, useEffect } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { exec } from 'child_process';
import { Spinner } from '../components/Spinner.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { CLI_VERSION, isOutdated } from '../lib/version.js';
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

async function fetchTargetVersion(
  pkgName: string,
  currentVersion: string,
): Promise<{ version: string; tag: string }> {
  const isPrerelease = currentVersion.includes('-');
  try {
    const res = await fetch(`https://registry.npmjs.org/-/package/${pkgName}/dist-tags`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { version: '', tag: 'latest' };
    const tags = (await res.json()) as Record<string, string>;
    const latestTag = tags.latest || '';
    const previewTag = tags.preview || '';

    if (isPrerelease && previewTag) {
      if (latestTag && isOutdated(previewTag, latestTag)) {
        return { version: latestTag, tag: 'latest' };
      }
      return { version: previewTag, tag: 'preview' };
    }
    return { version: latestTag || previewTag, tag: latestTag ? 'latest' : 'preview' };
  } catch {
    return { version: '', tag: 'latest' };
  }
}

function installGlobalPackage(
  spec: string,
  setState: React.Dispatch<React.SetStateAction<PackageStatus>>,
): Promise<void> {
  return new Promise<void>((resolve) => {
    exec(`npm install -g ${spec}`, (error, _stdout, stderr) => {
      if (error) {
        setState((prev) => ({
          ...prev,
          status: 'error',
          errorMsg: error.message || stderr || 'Failed to install updates',
        }));
      } else {
        setState((prev) => ({ ...prev, status: 'success' }));
      }
      resolve();
    });
  });
}

function UpgradeUI({ target }: UpgradeUIProps): React.ReactElement {
  const { exit } = useApp();
  const shouldUpgradeCli = !target || target.toLowerCase() === 'cli';
  const shouldUpgradeMcp = !target || target.toLowerCase() === 'mcp';

  const [cliState, setCliState] = useState<PackageStatus>({
    name: 'Ziphro CLI',
    pkgName: 'ziphro-cli',
    current: CLI_VERSION,
    latest: '',
    status: shouldUpgradeCli ? 'checking' : 'up-to-date',
    errorMsg: '',
  });

  const [mcpState, setMcpState] = useState<PackageStatus>({
    name: 'Ziphro MCP Server',
    pkgName: 'ziphro-mcp',
    current: '',
    latest: '',
    status: shouldUpgradeMcp ? 'checking' : 'up-to-date',
    errorMsg: '',
  });

  useEffect(() => {
    async function checkAndUpgrade() {
      const tasks: Promise<void>[] = [];

      let mcpCurrent = '';
      if (shouldUpgradeMcp) {
        mcpCurrent = await new Promise<string>((resolve) => {
          exec('npm list -g ziphro-mcp --json', (err, stdout) => {
            if (err) {
              resolve('');
              return;
            }
            try {
              const data = JSON.parse(stdout);
              resolve(data.dependencies?.['ziphro-mcp']?.version || '');
            } catch {
              resolve('');
            }
          });
        });
      }

      const cliTarget = shouldUpgradeCli
        ? await fetchTargetVersion('ziphro-cli', CLI_VERSION)
        : { version: '', tag: 'latest' };
      const mcpTarget = shouldUpgradeMcp
        ? await fetchTargetVersion('ziphro-mcp', mcpCurrent || CLI_VERSION)
        : { version: '', tag: 'latest' };

      if (shouldUpgradeCli) {
        if (!cliTarget.version) {
          setCliState((prev) => ({
            ...prev,
            status: 'error',
            errorMsg: 'Could not fetch latest version from registry.',
          }));
        } else {
          setCliState((prev) => ({ ...prev, latest: cliTarget.version }));
          if (isOutdated(CLI_VERSION, cliTarget.version)) {
            setCliState((prev) => ({ ...prev, status: 'upgrading' }));
            tasks.push(installGlobalPackage(`ziphro-cli@${cliTarget.tag}`, setCliState));
          } else {
            setCliState((prev) => ({ ...prev, status: 'up-to-date' }));
          }
        }
      }

      if (shouldUpgradeMcp) {
        if (!mcpTarget.version) {
          setMcpState((prev) => ({
            ...prev,
            status: 'error',
            errorMsg: 'Could not fetch latest version from registry.',
          }));
        } else {
          setMcpState((prev) => ({ ...prev, latest: mcpTarget.version, current: mcpCurrent }));
          const isMcpInstalled = !!mcpCurrent;

          if (!isMcpInstalled) {
            if (target === 'mcp') {
              setMcpState((prev) => ({ ...prev, status: 'upgrading' }));
              tasks.push(installGlobalPackage(`ziphro-mcp@${mcpTarget.tag}`, setMcpState));
            } else {
              setMcpState((prev) => ({ ...prev, status: 'not-installed' }));
            }
          } else if (isOutdated(mcpCurrent, mcpTarget.version)) {
            setMcpState((prev) => ({ ...prev, status: 'upgrading' }));
            tasks.push(installGlobalPackage(`ziphro-mcp@${mcpTarget.tag}`, setMcpState));
          } else {
            setMcpState((prev) => ({ ...prev, status: 'up-to-date' }));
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

  const manualInstallHint = CLI_VERSION.includes('-') ? '@preview' : '';

  return (
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <MiniHeader />

      <Box flexDirection="column" borderStyle="round" borderColor={BRAND.border} paddingX={2} paddingY={1} marginTop={1}>
        <Box marginBottom={1}>
          <Text color={BRAND.orange} bold>✦ Ziphro Upgrade</Text>
        </Box>

        {shouldUpgradeCli && (
          <Box flexDirection="column" marginBottom={1}>
            <Text bold color="white">Ziphro CLI:</Text>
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
                <Text color="gray" dimColor>Run manually: npm install -g ziphro-cli{manualInstallHint}</Text>
              </Box>
            )}
          </Box>
        )}

        {shouldUpgradeMcp && (
          <Box flexDirection="column">
            <Text bold color="white">Ziphro MCP Server:</Text>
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
                <Text color="gray" dimColor>Install manually: npm install -g ziphro-mcp{manualInstallHint}</Text>
                <Text color="gray" dimColor>Or install now with: ziphro upgrade mcp</Text>
              </Box>
            )}
            {mcpState.status === 'error' && (
              <Box flexDirection="column">
                <Text color="red">✗ Upgrade failed: {mcpState.errorMsg}</Text>
                <Text color="gray" dimColor>Run manually: npm install -g ziphro-mcp{manualInstallHint}</Text>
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
    .description('Upgrade Ziphro CLI and MCP Server. Target can be "cli", "mcp", or omitted to upgrade both.')
    .action(async (target?: string) => {
      const { render } = await import('ink');
      render(React.createElement(UpgradeUI, { target }));
    });
}
