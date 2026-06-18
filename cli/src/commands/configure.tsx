import React, { useState } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import type { Command } from 'commander';
import { readCredentials, writeCredentials } from '../lib/auth.js';
import { StatusBadge } from '../components/StarBurst.js';
import { AsciiHeader } from '../components/AsciiHeader.js';

interface ConfigureUIProps {
  initial: { apiUrl: string; email: string };
}

function ConfigureUI({ initial }: ConfigureUIProps): React.ReactElement {
  const { exit } = useApp();
  const fields = ['apiUrl', 'email', 'password'] as const;
  const [fieldIndex, setFieldIndex] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({
    apiUrl: initial.apiUrl,
    email: initial.email,
    password: '',
  });
  const [currentInput, setCurrentInput] = useState(
    initial.apiUrl,
  );
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const labels: Record<string, string> = {
    apiUrl: 'API URL',
    email: 'Email address',
    password: 'Master password (used for E2E encryption)',
  };

  useInput((input, key) => {
    if (done) return;

    if (key.return) {
      const field = fields[fieldIndex];
      if (!field) return;

      if (!currentInput.trim()) {
        setError(`${labels[field]} cannot be empty`);
        return;
      }
      setError('');
      const updated = { ...values, [field]: currentInput.trim() };
      setValues(updated);

      if (fieldIndex < fields.length - 1) {
        setFieldIndex(fieldIndex + 1);
        const nextField = fields[fieldIndex + 1];
        setCurrentInput(updated[nextField ?? 'password'] ?? '');
      } else {
        // Save
        const existing = readCredentials();
        writeCredentials({
          ...existing,
          api_url: updated.apiUrl,
          email: updated.email,
          password: updated.password,
        });
        setDone(true);
        setTimeout(() => exit(), 500);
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

  const currentField = fields[fieldIndex];

  return (
    <Box flexDirection="column" padding={1}>
      <AsciiHeader />

      <Box flexDirection="column" marginBottom={1}>
        <Text color="cyan" bold>
          ✦ Configure TaskAir
        </Text>
        <Text color="gray">
          Set up your credentials. Press Enter to confirm each field.
        </Text>
      </Box>

      {fields.map((field, i) => {
        const isActive = i === fieldIndex && !done;
        const isDone = i < fieldIndex || done;

        return (
          <Box key={field} flexDirection="column" marginBottom={0}>
            <Box>
              <Text color={isActive ? 'cyan' : isDone ? 'green' : 'gray'} bold>
                {isDone ? '✓ ' : isActive ? '→ ' : '  '}
              </Text>
              <Text color={isActive ? 'white' : isDone ? 'green' : 'gray'}>
                {labels[field]}:{' '}
              </Text>
              {isDone && field !== 'password' && (
                <Text color="cyan">{values[field]}</Text>
              )}
              {isDone && field === 'password' && (
                <Text color="gray">{'•'.repeat(8)}</Text>
              )}
              {isActive && (
                <Text color="cyan">
                  {field === 'password'
                    ? '•'.repeat(currentInput.length)
                    : currentInput}
                  <Text color="white">▌</Text>
                </Text>
              )}
            </Box>
          </Box>
        );
      })}

      {error && (
        <Box marginTop={1}>
          <StatusBadge type="error" message={error} />
        </Box>
      )}

      {done && (
        <Box marginTop={1} flexDirection="column">
          <StatusBadge
            type="success"
            message="Configuration saved to ~/.taskair/credentials"
          />
          <Text color="gray" dimColor>
            Run{' '}
            <Text color="cyan">taskair login</Text> to authenticate.
          </Text>
        </Box>
      )}

      <Box marginTop={1}>
        <Text color="gray" dimColor>
          Press Esc to cancel
        </Text>
      </Box>
    </Box>
  );
}

export function registerConfigure(program: Command): void {
  program
    .command('configure')
    .description('Set up API URL, email, and master password')
    .action(async () => {
      const existing = readCredentials();
      const { render } = await import('ink');
      render(
        React.createElement(ConfigureUI, {
          initial: {
            apiUrl: existing?.api_url ?? 'http://localhost:3001',
            email: existing?.email ?? '',
          },
        }),
      );
    });
}



