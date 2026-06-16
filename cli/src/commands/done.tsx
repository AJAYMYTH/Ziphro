import React, { useEffect, useState } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { getTask, updateTask } from '../lib/storage.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';

interface DoneUIProps {
  id: string;
  note?: string;
}

function DoneUI({ id, note }: DoneUIProps): React.ReactElement {
  const { exit } = useApp();
  const [status, setStatus] = useState<'success' | 'error'>('success');
  const [message, setMessage] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    const task = getTask(id);
    if (!task) {
      setMessage(`No task found with ID starting with "${id}"`);
      setStatus('error');
      setTimeout(() => exit(new Error('Task not found')), 1200);
      return;
    }

    if (task.status === 'completed') {
      setMessage(`Task is already marked as completed.`);
      setStatus('error');
      setTimeout(() => exit(), 1200);
      return;
    }

    const updated = updateTask(task.id, {
      status: 'completed',
      completed_at: new Date().toISOString(),
      completion_note: note,
    });

    if (updated) {
      setDescription(task.description);
      setMessage(`Task marked complete!`);
      setStatus('success');
      setTimeout(() => exit(), 1500);
    }
  }, []);

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />
      <Box marginTop={1} flexDirection="column">
        {status === 'success' ? (
          <>
            <StarBurst label={message} color="green" />
            {description && (
              <Box marginTop={1}>
                <Text color="gray">  </Text>
                <Text color="green">✓ </Text>
                <Text color="white">{description}</Text>
              </Box>
            )}
            {note && (
              <Box>
                <Text color="gray">  Note: </Text>
                <Text color="cyan">{note}</Text>
              </Box>
            )}
          </>
        ) : (
          <StatusBadge type="error" message={message} />
        )}
      </Box>
    </Box>
  );
}

export function registerDone(program: Command): void {
  program
    .command('done <id>')
    .alias('-d')
    .description('Mark a task as complete')
    .option('-n, --note <note>', 'Completion note')
    .action(async (id: string, options: Record<string, string>) => {
      const { render } = await import('ink');
      render(React.createElement(DoneUI, { id, note: options.note }));
    });
}



