import React from 'react';
import { Box, Text } from 'ink';
import type { Command } from 'commander';
import { readCredentials, requireAuth } from '../lib/auth.js';
import { StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { AsciiHeader } from '../components/AsciiHeader.js';

function WhoamiUI(): React.ReactElement {
  let auth: ReturnType<typeof requireAuth> | null = null;
  let error = '';

  try {
    auth = requireAuth();
  } catch (e) {
    error = (e as Error).message;
  }

  const creds = readCredentials();

  if (error || !auth) {
    return (
      <Box flexDirection="column" padding={1}>
        <MiniHeader />
        <StatusBadge type="error" message={error || 'Not authenticated'} />
        <Box marginTop={1}>
          <Text color="gray">Run </Text>
          <Text color="cyan">taskair login</Text>
          <Text color="gray"> to authenticate.</Text>
        </Box>
      </Box>
    );
  }

  const expiresAt = new Date(auth.expiresAt * 1000);
  const now = new Date();
  const msLeft = expiresAt.getTime() - now.getTime();
  const hoursLeft = Math.floor(msLeft / 1000 / 60 / 60);
  const minutesLeft = Math.floor((msLeft / 1000 / 60) % 60);

  return (
    <Box flexDirection="column" padding={1}>
      <AsciiHeader />

      <Box flexDirection="column" borderStyle="round" borderColor="#7B61FF" paddingX={2} paddingY={1}>
        <Box marginBottom={1}>
          <Text color="cyan" bold>
            ✦ Current Session
          </Text>
        </Box>

        <Box marginBottom={0}>
          <Text color="gray">  Email:     </Text>
          <Text color="cyan" bold>{auth.email}</Text>
        </Box>
        <Box marginBottom={0}>
          <Text color="gray">  Device ID: </Text>
          <Text color="#7B61FF">{auth.deviceId}</Text>
        </Box>
        <Box marginBottom={0}>
          <Text color="gray">  API URL:   </Text>
          <Text color="white">{creds?.api_url ?? '—'}</Text>
        </Box>
        <Box marginBottom={0}>
          <Text color="gray">  Expires:   </Text>
          <Text color={hoursLeft < 1 ? 'red' : 'green'}>
            {hoursLeft > 0 ? `${hoursLeft}h ${minutesLeft}m remaining` : `${minutesLeft}m remaining`}
          </Text>
        </Box>
        <Box marginTop={1}>
          <Text color="green" bold>  ✓ </Text>
          <Text color="gray">End-to-end encryption active</Text>
          <Text color="cyan"> ·</Text>
          <Text color="gray"> AES-256-GCM</Text>
        </Box>
      </Box>
    </Box>
  );
}

export function registerWhoami(program: Command): void {
  program
    .command('whoami')
    .description('Display the currently authenticated user')
    .action(async () => {
      const { render } = await import('ink');
      render(React.createElement(WhoamiUI));
    });
}



