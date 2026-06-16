import React, { useState, useEffect } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import type { Command } from 'commander';
import { getTask, updateTask } from '../lib/storage.js';
import type { Task, Priority, TaskStatus } from '../lib/types.js';
import { StarBurst, StatusBadge } from '../components/StarBurst.js';
import { MiniHeader } from '../components/AsciiHeader.js';

interface EditUIProps {
  id: string;
  updates: Partial<{
    description: string;
    priority: Priority;
    status: TaskStatus;
    due: string;
    tags: string;
    note: string;
  }>;
}

function EditUI({ id, updates }: EditUIProps): React.ReactElement {
  const { exit } = useApp();
  const [status, setStatus] = useState<'success' | 'error'>('success');
  const [message, setMessage] = useState('');
  const [changes, setChanges] = useState<string[]>([]);

  useEffect(() => {
    const task = getTask(id);
    if (!task) {
      setMessage(`No task found with ID starting with "${id}"`);
      setStatus('error');
      setTimeout(() => exit(new Error('Task not found')), 1200);
      return;
    }

    const taskUpdates: Partial<Task> = {};
    const changesLog: string[] = [];

    if (updates.description) {
      taskUpdates.description = updates.description;
      changesLog.push(`description → "${updates.description}"`);
    }
    if (updates.priority) {
      taskUpdates.priority = updates.priority;
      changesLog.push(`priority → ${updates.priority}`);
    }
    if (updates.status) {
      taskUpdates.status = updates.status;
      if (updates.status === 'completed') {
        taskUpdates.completed_at = new Date().toISOString();
      }
      changesLog.push(`status → ${updates.status}`);
    }
    if (updates.due) {
      taskUpdates.due_date = updates.due;
      changesLog.push(`due date → ${updates.due}`);
    }
    if (updates.tags) {
      taskUpdates.tags = updates.tags.split(',').map((t) => t.trim());
      changesLog.push(`tags → [${taskUpdates.tags.join(', ')}]`);
    }
    if (updates.note) {
      taskUpdates.completion_note = updates.note;
      changesLog.push(`note → "${updates.note}"`);
    }

    if (changesLog.length === 0) {
      setMessage('No changes specified. Use options like --description, --priority, etc.');
      setStatus('error');
      setTimeout(() => exit(), 1200);
      return;
    }

    const updated = updateTask(task.id, taskUpdates);
    if (updated) {
      setChanges(changesLog);
      setMessage(`Task ${task.id.slice(0, 8)} updated!`);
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
            <StarBurst label={message} color="magenta" />
            {changes.map((c) => (
              <Box key={c} marginTop={0}>
                <Text color="gray">  ↳ </Text>
                <Text color="white">{c}</Text>
              </Box>
            ))}
          </>
        ) : (
          <StatusBadge type="error" message={message} />
        )}
      </Box>
    </Box>
  );
}

export function registerEdit(program: Command): void {
  program
    .command('edit <id>')
    .alias('-e')
    .description('Update one or more fields of a task')
    .option('--description <text>', 'New description')
    .option('--priority <level>', 'New priority: high | medium | low')
    .option('--status <status>', 'New status: pending | in_progress | completed')
    .option('--due <datetime>', 'New due date')
    .option('--tags <tags>', 'New comma-separated tags')
    .option('--note <note>', 'Add a completion note')
    .action(async (id: string, options: Record<string, string>) => {
      const { render } = await import('ink');
      render(React.createElement(EditUI, { id, updates: options as any }));
    });
}



