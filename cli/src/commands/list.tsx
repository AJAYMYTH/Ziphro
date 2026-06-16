import React, { useEffect, useState } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { filterTasks, type TaskFilter } from '../lib/storage.js';
import type { Task } from '../lib/types.js';
import { TaskTable } from '../components/TaskTable.js';
import { TaskCompact } from '../components/TaskTable.js';
import { MiniHeader } from '../components/AsciiHeader.js';

interface ListUIProps {
  filter: TaskFilter;
  format: 'table' | 'compact' | 'json';
}

function ListUI({ filter, format }: ListUIProps): React.ReactElement {
  const { exit } = useApp();
  const [tasks, setTasks] = useState<Task[]>([]);

  useEffect(() => {
    const results = filterTasks(filter);
    // Sort: high priority first, then by updated_at
    results.sort((a, b) => {
      const pOrder = { high: 0, medium: 1, low: 2 };
      const pDiff = pOrder[a.priority] - pOrder[b.priority];
      if (pDiff !== 0) return pDiff;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
    setTasks(results);

    if (format === 'json') {
      console.log(JSON.stringify(results, null, 2));
      exit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (format === 'json') {
    return <Box />;
  }

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />

      {/* Active filters */}
      {(filter.status || filter.priority || filter.tags?.length) && (
        <Box marginBottom={1}>
          <Text color="gray" dimColor>
            Filters:{' '}
          </Text>
          {filter.status && (
            <Text color="cyan" dimColor>
              status={filter.status}{' '}
            </Text>
          )}
          {filter.priority && (
            <Text color="yellow" dimColor>
              priority={filter.priority}{' '}
            </Text>
          )}
          {filter.tags?.map((t) => (
            <Text key={t} color="#7B61FF" dimColor>
              #{t}{' '}
            </Text>
          ))}
        </Box>
      )}

      {format === 'table' && <TaskTable tasks={tasks} />}
      {format === 'compact' && <TaskCompact tasks={tasks} />}
    </Box>
  );
}

export function registerList(program: Command): void {
  program
    .command('list')
    .alias('-l')
    .description('List tasks with optional filters')
    .option('-s, --status <status>', 'Filter by status: pending | in_progress | completed | all', 'all')
    .option('-p, --priority <priority>', 'Filter by priority: high | medium | low | all', 'all')
    .option('-t, --tags <tags>', 'Filter by comma-separated tags')
    .option('-f, --format <format>', 'Output format: table | compact | json', 'table')
    .action(async (options: Record<string, string>) => {
      const filter: TaskFilter = {};

      if (options.status && options.status !== 'all') {
        filter.status = options.status;
      }
      if (options.priority && options.priority !== 'all') {
        filter.priority = options.priority;
      }
      if (options.tags) {
        filter.tags = options.tags.split(',').map((t: string) => t.trim());
      }

      const format = (['table', 'compact', 'json'].includes(options.format)
        ? options.format
        : 'table') as 'table' | 'compact' | 'json';

      if (format === 'json') {
        const results = filterTasks(filter);
        console.log(JSON.stringify(results, null, 2));
        return;
      }

      const { render } = await import('ink');
      render(React.createElement(ListUI, { filter, format }));
    });
}



