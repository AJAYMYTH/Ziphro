import React, { useState, useEffect } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import type { Command } from 'commander';
import { hostname } from 'os';
import { readCredentials, writeCredentials } from '../lib/auth.js';
import { apiLogin, apiRegisterDevice } from '../lib/api.js';
import { Spinner } from '../components/Spinner.js';
import { StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';

type Stage = 'input_email' | 'input_password' | 'loading' | 'success' | 'error';

function LoginUI(): React.ReactElement {
  const { exit } = useApp();
  const creds = readCredentials();

  const [email, setEmail] = useState(creds?.email ?? '');
  const [password, setPassword] = useState('');
  const [stage, setStage] = useState<Stage>('input_email');
  const [currentInput, setCurrentInput] = useState(creds?.email ?? '');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (stage === 'loading') {
      const apiUrl = creds?.api_url ?? 'https://api-taskair.vercel.app';

      apiLogin(apiUrl, email, password).then(async (res) => {
        if (res.success && res.data) {
          const accessToken = res.data.access_token;
          const deviceName = `${hostname() || 'CLI'} - ${process.platform || 'Client'}`;

          // Register device with backend to avoid foreign key violations on sync
          const devRes = await apiRegisterDevice(apiUrl, accessToken, deviceName, 'cli');

          if (devRes.success && devRes.data) {
            const existing = readCredentials();
            writeCredentials({
              ...existing,
              api_url: apiUrl,
              email,
              access_token: accessToken,
              refresh_token: res.data.refresh_token,
              expires_at: res.data.expires_at,
              device_id: devRes.data.id,
            });
            setStage('success');
            setTimeout(() => exit(), 1200);
          } else {
            setErrorMsg(devRes.error?.message ?? 'Device registration failed');
            setStage('error');
            setTimeout(() => exit(new Error(devRes.error?.message)), 1500);
          }
        } else {
          setErrorMsg(res.error?.message ?? 'Login failed');
          setStage('error');
          setTimeout(() => exit(new Error(res.error?.message)), 1500);
        }
      });
    }
  }, [stage]);

  useInput((input, key) => {
    if (stage === 'loading' || stage === 'success') return;

    if (key.return) {
      if (stage === 'input_email') {
        if (!currentInput.trim()) return;
        setEmail(currentInput.trim());
        setCurrentInput('');
        setStage('input_password');
      } else if (stage === 'input_password') {
        if (!currentInput.trim()) return;
        setPassword(currentInput.trim());
        setCurrentInput('');
        setStage('loading');
      }
      return;
    }

    if (key.backspace || key.delete) {
      setCurrentInput((v) => v.slice(0, -1));
      return;
    }

    if (key.escape) {
      exit();
      return;
    }

    setCurrentInput((v) => v + input);
  });

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />

      <Box flexDirection="column" marginBottom={1}>
        <Text color="cyan" bold>
          ✦ Login to TaskAir
        </Text>
      </Box>

      {/* Email field */}
      <Box marginBottom={0}>
        <Text color={stage === 'input_email' ? 'cyan' : 'green'} bold>
          {stage !== 'input_email' ? '✓ ' : '→ '}
        </Text>
        <Text color="white">Email: </Text>
        {stage === 'input_email' ? (
          <Text color="cyan">
            {currentInput}
            <Text color="white">▌</Text>
          </Text>
        ) : (
          <Text color="cyan">{email}</Text>
        )}
      </Box>

      {/* Password field */}
      {(stage === 'input_password' ||
        stage === 'loading' ||
        stage === 'success' ||
        stage === 'error') && (
        <Box marginBottom={0}>
          <Text
            color={stage === 'input_password' ? 'cyan' : stage === 'success' ? 'green' : 'gray'}
            bold
          >
            {stage !== 'input_password' ? '✓ ' : '→ '}
          </Text>
          <Text color="white">Password: </Text>
          {stage === 'input_password' ? (
            <Text color="cyan">
              {'•'.repeat(currentInput.length)}
              <Text color="white">▌</Text>
            </Text>
          ) : (
            <Text color="gray">{'•'.repeat(8)}</Text>
          )}
        </Box>
      )}

      {/* Status */}
      <Box marginTop={1}>
        {stage === 'loading' && <Spinner label="Authenticating…" type="orbit" />}
        {stage === 'success' && (
          <StatusBadge type="success" message={`Logged in as ${email}`} />
        )}
        {stage === 'error' && (
          <StatusBadge type="error" message={errorMsg} />
        )}
      </Box>

      {(stage === 'input_email' || stage === 'input_password') && (
        <Box marginTop={1}>
          <Text color="gray" dimColor>
            Press Enter to confirm · Esc to cancel
          </Text>
        </Box>
      )}
    </Box>
  );
}

export function registerLogin(program: Command): void {
  program
    .command('login')
    .description('Authenticate with TaskAir API')
    .action(async () => {
      const { render } = await import('ink');
      render(React.createElement(LoginUI));
    });
}



