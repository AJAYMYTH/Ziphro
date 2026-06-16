import React, { useEffect, useState } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../lib/auth.js';
import { insertTask } from '../lib/storage.js';
import type { Task, Priority } from '../lib/types.js';
import { Spinner } from '../components/Spinner.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';

interface AddUIProps {
  description: string;
  priority: Priority;
  due?: string;
  tags: string[];
}

function AddUI({
  description,
  priority,
  due,
  tags,
}: AddUIProps): React.ReactElement {
  const { exit } = useApp();
  const [status, setStatus] = useState<'working' | 'success' | 'error'>('working');
  const [taskId, setTaskId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    try {
      const auth = requireAuth();
      const task: Task = {
        id: uuidv4(),
        description,
        priority,
        status: 'pending',
        tags,
        due_date: due,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        device_id: auth.deviceId,
        vector_clock: { [auth.deviceId]: 1 },
      };

      insertTask(task);
      setTaskId(task.id.slice(0, 8));
      setStatus('success');
      setTimeout(() => exit(), 1500);
    } catch (e) {
      setErrorMsg((e as Error).message);
      setStatus('error');
      setTimeout(() => exit(e as Error), 1500);
    }
  }, []);

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />

      {status === 'working' && (
        <Spinner label="Creating task…" type="star" color="magenta" />
      )}

      {status === 'success' && (
        <Box flexDirection="column">
          <StarBurst label={`Task created! ID: ${taskId}`} color="cyan" />
          <Box marginTop={1} flexDirection="column">
            <Box>
              <Text color="gray">  Description: </Text>
              <Text color="white">{description}</Text>
            </Box>
            <Box>
              <Text color="gray">  Priority:    </Text>
              <Text
                color={
                  priority === 'high'
                    ? 'red'
                    : priority === 'medium'
                    ? 'yellow'
                    : 'green'
                }
                bold
              >
                {priority.toUpperCase()}
              </Text>
            </Box>
            {due && (
              <Box>
                <Text color="gray">  Due date:    </Text>
                <Text color="cyan">{due}</Text>
              </Box>
            )}
            {tags.length > 0 && (
              <Box>
                <Text color="gray">  Tags:        </Text>
                <Text color="#7B61FF">{tags.join(', ')}</Text>
              </Box>
            )}
            <Box marginTop={1}>
              <Text color="gray" dimColor>
                Queued for sync · Run{' '}
              </Text>
              <Text color="cyan" dimColor>
                taskair sync
              </Text>
              <Text color="gray" dimColor>
                {' '}
                to push to cloud
              </Text>
            </Box>
          </Box>
        </Box>
      )}

      {status === 'error' && (
        <StatusBadge type="error" message={errorMsg} />
      )}
    </Box>
  );
}

export function registerAdd(program: Command): void {
  program
    .command('add [description]')
    .alias('-a')
    .description('Create a new task')
    .option('-p, --priority <level>', 'Priority: high | medium | low', 'medium')
    .option('-d, --due <datetime>', 'Due date (ISO 8601 or YYYY-MM-DD)')
    .option('-t, --tags <tags>', 'Comma-separated tags')
    .action(async (description: string | undefined, options: Record<string, string>) => {
      if (!description) {
        console.error('✗ Description is required. Usage: taskair add "description"');
        process.exit(1);
      }

      const priority = (['high', 'medium', 'low'].includes(options.priority)
        ? options.priority
        : 'medium') as Priority;

      const tags = options.tags
        ? options.tags.split(',').map((t: string) => t.trim()).filter(Boolean)
        : [];

      const { render } = await import('ink');
      render(
        React.createElement(AddUI, {
          description,
          priority,
          due: options.due,
          tags,
        }),
      );
    });
}



