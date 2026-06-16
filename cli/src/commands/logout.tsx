import React, { useEffect, useState } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { readCredentials, clearTokens } from '../lib/auth.js';
import { apiLogout } from '../lib/api.js';
import { Spinner } from '../components/Spinner.js';
import { StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';

function LogoutUI(): React.ReactElement {
  const { exit } = useApp();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const creds = readCredentials();

    if (!creds?.access_token) {
      setMessage('Not logged in.');
      setStatus('error');
      setTimeout(() => exit(), 1000);
      return;
    }

    apiLogout(creds.api_url, creds.access_token).finally(() => {
      clearTokens();
      setMessage(`Logged out. Session cleared for ${creds.email}`);
      setStatus('success');
      setTimeout(() => exit(), 1200);
    });
  }, []);

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />
      <Box marginTop={1}>
        {status === 'loading' && <Spinner label="Logging out…" type="orbit" />}
        {status === 'success' && (
          <StatusBadge type="success" message={message} />
        )}
        {status === 'error' && (
          <StatusBadge type="error" message={message} />
        )}
      </Box>
    </Box>
  );
}

export function registerLogout(program: Command): void {
  program
    .command('logout')
    .description('Clear local credentials and revoke session')
    .action(async () => {
      const { render } = await import('ink');
      render(React.createElement(LogoutUI));
    });
}



