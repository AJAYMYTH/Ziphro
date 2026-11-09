import React from 'react';
import { Box, Text } from 'ink';
import type { Command } from 'commander';
import { readCredentials, requireAuth } from '../lib/auth.js';
import { StatusBadge } from '../components/StarBurst.js';
import { MiniHeader, AsciiHeader } from '../components/AsciiHeader.js';
import { BRAND } from '../lib/theme.js';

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
      <Box flexDirection="column" paddingX={1} paddingY={0}>
        <MiniHeader />
        <Box marginTop={1}>
          <StatusBadge type="error" message={error || 'Not authenticated'} />
        </Box>
        <Box marginTop={1}>
          <Text color={BRAND.muted}>Run </Text>
          <Text color={BRAND.orange} bold>taskair login</Text>
          <Text color={BRAND.muted}> to authenticate into your cryptographic vault.</Text>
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
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <AsciiHeader />

      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor={BRAND.border}
        paddingX={2}
        paddingY={1}
      >
        <Box marginBottom={1} justifyContent="space-between">
          <Text color={BRAND.orange} bold>
            ✦ Authenticated Vault Session
          </Text>
          <Text color={BRAND.muted}>ACTIVE</Text>
        </Box>

        <Box marginBottom={0}>
          <Text color={BRAND.muted}>  Email:     </Text>
          <Text color={BRAND.white} bold>{auth.email}</Text>
        </Box>
        <Box marginBottom={0}>
          <Text color={BRAND.muted}>  Device ID: </Text>
          <Text color={BRAND.orange}>{auth.deviceId}</Text>
        </Box>
        <Box marginBottom={0}>
          <Text color={BRAND.muted}>  API URL:   </Text>
          <Text color={BRAND.subtle}>{creds?.api_url ?? '—'}</Text>
        </Box>
        <Box marginBottom={0}>
          <Text color={BRAND.muted}>  Expires:   </Text>
          <Text color={hoursLeft < 1 ? BRAND.error : BRAND.success} bold>
            {hoursLeft > 0 ? `${hoursLeft}h ${minutesLeft}m remaining` : `${minutesLeft}m remaining`}
          </Text>
        </Box>
        <Box marginTop={1}>
          <Text color={BRAND.success} bold>  ✓ </Text>
          <Text color={BRAND.muted}>Zero-knowledge encryption active · </Text>
          <Text color={BRAND.orange} bold>AES-256-GCM</Text>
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
