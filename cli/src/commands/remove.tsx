import React, { useEffect, useState } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import type { Command } from 'commander';
import { getTask, deleteTask } from '../lib/storage.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';

interface RemoveUIProps {
  id: string;
  force: boolean;
}

function RemoveUI({ id, force }: RemoveUIProps): React.ReactElement {
  const { exit } = useApp();
  const [stage, setStage] = useState<'confirm' | 'success' | 'error' | 'cancelled'>('confirm');
  const [message, setMessage] = useState('');

  const task = getTask(id);

  useEffect(() => {
    if (!task) {
      setMessage(`No task found with ID starting with "${id}"`);
      setStage('error');
      setTimeout(() => exit(new Error('Task not found')), 1200);
      return;
    }

    if (force) {
      const deleted = deleteTask(task.id);
      if (deleted) {
        setMessage(`Task removed: ${task.description}`);
        setStage('success');
        setTimeout(() => exit(), 1200);
      }
    }
  }, []);

  useInput((input) => {
    if (stage !== 'confirm' || !task) return;

    if (input.toLowerCase() === 'y') {
      const deleted = deleteTask(task.id);
      if (deleted) {
        setMessage(`Task removed: ${task.description}`);
        setStage('success');
        setTimeout(() => exit(), 1200);
      }
    } else if (input.toLowerCase() === 'n' || input === '') {
      setStage('cancelled');
      setTimeout(() => exit(), 800);
    }
  });

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />

      {!task && stage !== 'error' && (
        <StatusBadge type="error" message={`No task found with ID "${id}"`} />
      )}

      {task && stage === 'confirm' && (
        <Box flexDirection="column">
          <Box marginBottom={1}>
            <Text color="yellow" bold>⚠ </Text>
            <Text color="white">Delete this task?</Text>
          </Box>
          <Box marginBottom={1} paddingX={2} flexDirection="column">
            <Box>
              <Text color="gray">ID:          </Text>
              <Text color="cyan">{task.id.slice(0, 8)}</Text>
            </Box>
            <Box>
              <Text color="gray">Description: </Text>
              <Text color="white">{task.description}</Text>
            </Box>
            <Box>
              <Text color="gray">Status:      </Text>
              <Text color="yellow">{task.status}</Text>
            </Box>
          </Box>
          <Box>
            <Text color="gray">Type </Text>
            <Text color="green" bold>y</Text>
            <Text color="gray"> to confirm or </Text>
            <Text color="red" bold>n</Text>
            <Text color="gray"> to cancel: </Text>
          </Box>
        </Box>
      )}

      {stage === 'success' && (
        <StarBurst label={message} color="cyan" />
      )}
      {stage === 'error' && <StatusBadge type="error" message={message} />}
      {stage === 'cancelled' && (
        <StatusBadge type="info" message="Deletion cancelled." />
      )}
    </Box>
  );
}

export function registerRemove(program: Command): void {
  program
    .command('remove <id>')
    .alias('-r')
    .description('Delete a task')
    .option('--force', 'Skip confirmation prompt', false)
    .action(async (id: string, options: { force: boolean }) => {
      const { render } = await import('ink');
      render(React.createElement(RemoveUI, { id, force: options.force }));
    });
}



