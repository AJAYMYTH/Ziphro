import React, { useState, useEffect } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import type { Command } from 'commander';
import { hostname } from 'os';
import { readCredentials, writeCredentials } from '../lib/auth.js';
import { apiLogin, apiRegisterDevice } from '../lib/api.js';
import { deriveAccountKeys } from '../lib/crypto.js';
import { Spinner } from '../components/Spinner.js';
import { StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { BRAND } from '../lib/theme.js';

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

      (async () => {
        try {
          // Zero-knowledge dual key derivation client-side (SEC-01)
          const { authSecret, encKey } = await deriveAccountKeys(password, email);

          let res = await apiLogin(apiUrl, email, authSecret);
          // Fallback to legacy password during migration
          if (!res.success) {
            const legacyRes = await apiLogin(apiUrl, email, password);
            if (legacyRes.success) {
              res = legacyRes;
            }
          }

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
                vault_key: Buffer.from(encKey).toString('base64'),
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
        } catch (err) {
          setErrorMsg((err as Error).message || 'Authentication error');
          setStage('error');
          setTimeout(() => exit(err as Error), 1500);
        }
      })();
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
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <MiniHeader />

      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor={BRAND.border}
        paddingX={2}
        paddingY={1}
        marginTop={1}
      >
        <Box marginBottom={1} justifyContent="space-between">
          <Text color={BRAND.orange} bold>
            ✦ TaskAir Vault Authentication
          </Text>
          <Text color={BRAND.muted}>E2EE AES-256-GCM</Text>
        </Box>

        {/* Email field */}
        <Box marginBottom={0}>
          <Text color={stage === 'input_email' ? BRAND.orange : BRAND.success} bold>
            {stage !== 'input_email' ? '✓ ' : '→ '}
          </Text>
          <Text color={BRAND.muted}>Email:    </Text>
          {stage === 'input_email' ? (
            <Text color={BRAND.white} bold>
              {currentInput}
              <Text color={BRAND.orange}>█</Text>
            </Text>
          ) : (
            <Text color={BRAND.white}>{email}</Text>
          )}
        </Box>

        {/* Password field */}
        {(stage === 'input_password' ||
          stage === 'loading' ||
          stage === 'success' ||
          stage === 'error') && (
          <Box marginBottom={0}>
            <Text
              color={stage === 'input_password' ? BRAND.orange : stage === 'success' ? BRAND.success : BRAND.muted}
              bold
            >
              {stage !== 'input_password' ? '✓ ' : '→ '}
            </Text>
            <Text color={BRAND.muted}>Password: </Text>
            {stage === 'input_password' ? (
              <Text color={BRAND.orange}>
                {'•'.repeat(currentInput.length)}
                <Text color={BRAND.orange}>█</Text>
              </Text>
            ) : (
              <Text color={BRAND.muted}>{'•'.repeat(8)}</Text>
            )}
          </Box>
        )}

        {/* Status */}
        <Box marginTop={1}>
          {stage === 'loading' && (
            <Spinner label="Deriving zero-knowledge keys & authenticating…" type="orbit" color={BRAND.orange} />
          )}
          {stage === 'success' && (
            <StatusBadge type="success" message={`Authenticated successfully as ${email}`} />
          )}
          {stage === 'error' && (
            <StatusBadge type="error" message={errorMsg} />
          )}
        </Box>

        {(stage === 'input_email' || stage === 'input_password') && (
          <Box marginTop={1}>
            <Text color={BRAND.muted}>
              Press <Text color={BRAND.orange} bold>[Enter]</Text> to confirm · <Text color={BRAND.orange} bold>[Esc]</Text> to cancel
            </Text>
          </Box>
        )}
      </Box>
    </Box>
  );
}

export function registerLogin(program: Command): void {
  program
    .command('login')
    .description('Authenticate with TaskAir API (Zero-Knowledge)')
    .action(async () => {
      const { render } = await import('ink');
      render(React.createElement(LoginUI));
    });
}
