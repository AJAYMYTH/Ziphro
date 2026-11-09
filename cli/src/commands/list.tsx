import React, { useEffect, useState } from 'react';
import { Box, Text, useApp, render } from 'ink';
import type { Command } from 'commander';
import { filterTasks, type TaskFilter } from '../lib/storage.js';
import type { Task } from '../lib/types.js';
import { TaskTable, TaskCompact } from '../components/TaskTable.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { InteractiveDashboard } from '../components/InteractiveDashboard.js';
import { BRAND } from '../lib/theme.js';

interface ListUIProps {
  filter: TaskFilter;
  format: 'table' | 'compact' | 'json';
}

function ListUI({ filter, format }: ListUIProps): React.ReactElement {
  const { exit } = useApp();
  const [tasks] = useState<Task[]>(() => {
    const results = filterTasks(filter);
    // Sort: high priority first, then by updated_at
    results.sort((a, b) => {
      const pOrder = { high: 0, medium: 1, low: 2 };
      const pDiff = pOrder[a.priority] - pOrder[b.priority];
      if (pDiff !== 0) return pDiff;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
    return results;
  });

  useEffect(() => {
    if (format === 'json') {
      console.log(JSON.stringify(tasks, null, 2));
      exit();
    } else {
      const t = setTimeout(() => exit(), 50);
      return () => clearTimeout(t);
    }
  }, [exit, format, tasks]);

  if (format === 'json') {
    return <Box />;
  }

  return (
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <MiniHeader />

      {/* Active filters */}
      {(filter.status || filter.priority || filter.tags?.length) && (
        <Box marginBottom={1} gap={1}>
          <Text color={BRAND.muted}>
            Active Filters:
          </Text>
          {filter.status && (
            <Text color={BRAND.orange} bold>
              status={filter.status}
            </Text>
          )}
          {filter.priority && (
            <Text
              color={
                filter.priority === 'high'
                  ? BRAND.error
                  : filter.priority === 'medium'
                  ? BRAND.warning
                  : BRAND.success
              }
              bold
            >
              priority={filter.priority}
            </Text>
          )}
          {filter.tags?.map((t) => (
            <Text key={t} color={BRAND.tag}>
              #{t}
            </Text>
          ))}
        </Box>
      )}

      {format === 'table' && <TaskTable tasks={tasks} maxRows={100} />}
      {format === 'compact' && <TaskCompact tasks={tasks} />}
    </Box>
  );
}

export function registerList(program: Command): void {
  program
    .command('list')
    .alias('-l')
    .description('List tasks with optional filters or interactive mode')
    .option('-s, --status <status>', 'Filter by status: pending | in_progress | completed | all', 'all')
    .option('-p, --priority <priority>', 'Filter by priority: high | medium | low | all', 'all')
    .option('-t, --tags <tags>', 'Filter by comma-separated tags')
    .option('-f, --format <format>', 'Output format: table | compact | json', 'table')
    .option('-i, --interactive', 'Open in interactive TUI mode with keyboard navigation', false)
    .action(async (options: { status?: string; priority?: string; tags?: string; format?: string; interactive?: boolean }) => {
      if (options.interactive) {
        render(React.createElement(InteractiveDashboard));
        return;
      }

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

      const format = (['table', 'compact', 'json'].includes(options.format || 'table')
        ? options.format
        : 'table') as 'table' | 'compact' | 'json';

      render(React.createElement(ListUI, { filter, format }));
    });
}
