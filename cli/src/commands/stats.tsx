import React, { useEffect } from 'react';
import { Box, Text, useApp } from 'ink';
import type { Command } from 'commander';
import { computeStats } from '../lib/storage.js';
import { MiniHeader } from '../components/AsciiHeader.js';

function ProgressBar({
  value,
  max,
  width = 30,
  color = 'cyan',
}: {
  value: number;
  max: number;
  width?: number;
  color?: string;
}): React.ReactElement {
  const filled = max > 0 ? Math.round((value / max) * width) : 0;
  const empty = width - filled;
  return (
    <Box>
      <Text color="gray">│</Text>
      <Text color={color as any}>{'█'.repeat(filled)}</Text>
      <Text color="gray">{'░'.repeat(empty)}</Text>
      <Text color="gray">│</Text>
    </Box>
  );
}

function StatsUI(): React.ReactElement {
  const { exit } = useApp();
  const stats = computeStats();

  useEffect(() => {
    setTimeout(() => exit(), 100);
  }, []);

  const rows = [
    { label: 'Total tasks', value: stats.total, color: 'white' },
    { label: 'Pending', value: stats.pending, color: 'white' },
    { label: 'In Progress', value: stats.in_progress, color: 'cyan' },
    { label: 'Completed', value: stats.completed, color: 'green' },
    { label: 'Overdue', value: stats.overdue, color: stats.overdue > 0 ? 'red' : 'green' },
  ];

  const priorityRows = [
    { label: '🔴 High Priority', value: stats.high_priority, color: 'red' },
    { label: '🟡 Medium Priority', value: stats.medium_priority, color: 'yellow' },
    { label: '🟢 Low Priority', value: stats.low_priority, color: 'green' },
  ];

  return (
    <Box flexDirection="column" padding={1}>
      <MiniHeader />

      <Box marginBottom={1}>
        <Text color="cyan" bold>✦ Task Analytics</Text>
      </Box>

      {/* Completion Rate */}
      <Box flexDirection="column" marginBottom={1}>
        <Box marginBottom={0}>
          <Text color="gray">Completion Rate </Text>
          <Text color="cyan" bold>{stats.completion_rate}%</Text>
        </Box>
        <ProgressBar value={stats.completion_rate} max={100} color="cyan" />
      </Box>

      {/* Stats Table */}
      <Box flexDirection="column" borderStyle="round" borderColor="#7B61FF" paddingX={2} paddingY={1} marginBottom={1}>
        <Text color="#7B61FF" bold>Status Breakdown</Text>
        {rows.map((row) => (
          <Box key={row.label}>
            <Text color="gray">  {row.label.padEnd(16)}</Text>
            <Text color={row.color as any} bold>
              {String(row.value).padStart(4)}
            </Text>
            {stats.total > 0 && (
              <>
                <Text color="gray">  </Text>
                <ProgressBar
                  value={row.value}
                  max={stats.total}
                  width={20}
                  color={row.color}
                />
              </>
            )}
          </Box>
        ))}
      </Box>

      {/* Priority breakdown */}
      <Box flexDirection="column" borderStyle="round" borderColor="#7B61FF" paddingX={2} paddingY={1}>
        <Text color="#7B61FF" bold>Priority Breakdown</Text>
        {priorityRows.map((row) => (
          <Box key={row.label}>
            <Text color="gray">  {row.label.padEnd(20)}</Text>
            <Text color={row.color as any} bold>
              {String(row.value).padStart(4)}
            </Text>
            {stats.total > 0 && (
              <>
                <Text color="gray">  </Text>
                <ProgressBar
                  value={row.value}
                  max={stats.total}
                  width={20}
                  color={row.color}
                />
              </>
            )}
          </Box>
        ))}
      </Box>

      {stats.overdue > 0 && (
        <Box marginTop={1}>
          <Text color="red" bold>⚠ </Text>
          <Text color="red">{stats.overdue} overdue task{stats.overdue > 1 ? 's' : ''} — check your schedule!</Text>
        </Box>
      )}

      {stats.total === 0 && (
        <Box marginTop={1}>
          <Text color="gray">No tasks yet. Run </Text>
          <Text color="cyan">taskair add "description"</Text>
          <Text color="gray"> to get started.</Text>
        </Box>
      )}
    </Box>
  );
}

export function registerStats(program: Command): void {
  program
    .command('stats')
    .description('Show task analytics and completion stats')
    .action(async () => {
      const { render } = await import('ink');
      render(React.createElement(StatsUI));
    });
}



