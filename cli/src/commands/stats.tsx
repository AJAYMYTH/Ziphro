import React, { useEffect, useState } from 'react';
import { Box, Text, useApp, useInput, render } from 'ink';
import type { Command } from 'commander';
import { computeStats, getAllTasks } from '../lib/storage.js';
import { MiniHeader } from '../components/AsciiHeader.js';
import { isOverdue } from '../components/TaskTable.js';
import { BRAND } from '../lib/theme.js';

interface ProgressBarProps {
  value: number;
  max: number;
  width?: number;
  color?: string;
  showPercent?: boolean;
}

function ProgressBar({
  value,
  max,
  width = 24,
  color = 'cyan',
  showPercent = false,
}: ProgressBarProps): React.ReactElement {
  const percent = max > 0 ? Math.round((value / max) * 100) : 0;
  const filled = max > 0 ? Math.min(width, Math.round((value / max) * width)) : 0;
  const empty = Math.max(0, width - filled);

  return (
    <Box>
      <Text color="gray">╢</Text>
      <Text color={color as any}>{'█'.repeat(filled)}</Text>
      <Text color="gray">{'░'.repeat(empty)}</Text>
      <Text color="gray">╟</Text>
      {showPercent && (
        <Text color={color as any} bold>
          {' '}
          {String(percent).padStart(3)}%
        </Text>
      )}
    </Box>
  );
}

function StatCard({
  title,
  value,
  subtitle,
  borderColor = 'gray',
  valueColor = 'white',
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  borderColor?: string;
  valueColor?: string;
}): React.ReactElement {
  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor={borderColor}
      paddingX={2}
      paddingY={0}
      flexGrow={1}
      minWidth={16}
    >
      <Text color="gray" dimColor wrap="truncate">
        {title.toUpperCase()}
      </Text>
      <Text color={valueColor as any} bold wrap="truncate">
        {value}
      </Text>
      {subtitle && (
        <Text color="gray" dimColor wrap="truncate">
          {subtitle}
        </Text>
      )}
    </Box>
  );
}

interface StatsUIProps {
  live?: boolean;
}

function StatsUI({ live = false }: StatsUIProps): React.ReactElement {
  const { exit } = useApp();
  const [stats, setStats] = useState(computeStats());
  const [tasks, setTasks] = useState(getAllTasks());

  useEffect(() => {
    if (!live) {
      const timer = setTimeout(() => exit(), 100);
      return () => clearTimeout(timer);
    }
  }, [live, exit]);

  // Live polling if --live requested
  useEffect(() => {
    if (!live) return;
    const interval = setInterval(() => {
      setStats(computeStats());
      setTasks(getAllTasks());
    }, 1000);
    return () => clearInterval(interval);
  }, [live]);

  useInput(
    (input, key) => {
      if (live && (input === 'q' || key.escape || (key.ctrl && input === 'c'))) {
        exit();
      }
    },
    { isActive: Boolean(live && process.stdin?.isTTY && typeof process.stdin?.setRawMode === 'function') }
  );

  const overdueTasks = tasks.filter(isOverdue);
  const completionRate = stats.completion_rate;

  const statusRows = [
    { label: 'Pending', value: stats.pending, color: BRAND.muted, desc: 'Awaiting action' },
    { label: 'In Progress', value: stats.in_progress, color: BRAND.info, desc: 'Currently active' },
    { label: 'Completed', value: stats.completed, color: BRAND.success, desc: 'Resolved' },
    { label: 'Overdue', value: stats.overdue, color: stats.overdue > 0 ? BRAND.error : BRAND.success, desc: 'Past due date' },
  ];

  const priorityRows = [
    { label: '● High Priority', value: stats.high_priority, color: BRAND.error },
    { label: '▲ Medium Priority', value: stats.medium_priority, color: BRAND.warning },
    { label: '◆ Low Priority', value: stats.low_priority, color: BRAND.success },
  ];

  return (
    <Box flexDirection="column" paddingX={1} paddingY={0}>
      <MiniHeader />

      <Box marginBottom={1} justifyContent="space-between" alignItems="center">
        <Text color={BRAND.orange} bold>
          ✦ TaskAir Performance Analytics
        </Text>
        {live && (
          <Box borderStyle="round" borderColor={BRAND.success} paddingX={1}>
            <Text color={BRAND.success}>● LIVE (Press 'q' to exit)</Text>
          </Box>
        )}
      </Box>

      {/* ── 4 KPI Grid Cards ───────────────────────────────────────────────── */}
      <Box gap={1} marginBottom={1}>
        <StatCard
          title="Total Tasks"
          value={stats.total}
          subtitle="All items in local store"
          borderColor={BRAND.border}
          valueColor={BRAND.white}
        />
        <StatCard
          title="Completion Rate"
          value={`${completionRate}%`}
          subtitle={`${stats.completed} of ${stats.total} resolved`}
          borderColor={BRAND.border}
          valueColor={completionRate > 75 ? BRAND.success : BRAND.orange}
        />
        <StatCard
          title="Active (In Prog)"
          value={stats.in_progress}
          subtitle="Focused in flight"
          borderColor={BRAND.border}
          valueColor={BRAND.info}
        />
        <StatCard
          title="Overdue Alert"
          value={stats.overdue}
          subtitle={stats.overdue > 0 ? 'Action required!' : 'Zero overdue items'}
          borderColor={stats.overdue > 0 ? BRAND.error : BRAND.border}
          valueColor={stats.overdue > 0 ? BRAND.error : BRAND.success}
        />
      </Box>

      {/* ── Progress & Breakdown Panes ──────────────────────────────────────── */}
      <Box gap={1} marginBottom={1}>
        {/* Status Breakdown Box */}
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor={BRAND.border}
          paddingX={2}
          paddingY={1}
          flexGrow={1}
        >
          <Text color={BRAND.white} bold>
            Status Distribution
          </Text>
          <Box height={1} />
          {statusRows.map((row) => (
            <Box key={row.label} justifyContent="space-between" alignItems="center" marginBottom={0}>
              <Box width={16}>
                <Text color={BRAND.muted}>{row.label}</Text>
              </Box>
              <Box width={6}>
                <Text color={row.color as any} bold>
                  {String(row.value).padStart(4)}
                </Text>
              </Box>
              <ProgressBar
                value={row.value}
                max={stats.total}
                width={16}
                color={row.color}
                showPercent
              />
            </Box>
          ))}
        </Box>

        {/* Priority Breakdown Box */}
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor={BRAND.border}
          paddingX={2}
          paddingY={1}
          flexGrow={1}
        >
          <Text color={BRAND.white} bold>
            Priority Allocation
          </Text>
          <Box height={1} />
          {priorityRows.map((row) => (
            <Box key={row.label} justifyContent="space-between" alignItems="center" marginBottom={0}>
              <Box width={20}>
                <Text color={row.color as any}>{row.label}</Text>
              </Box>
              <Box width={6}>
                <Text color={row.color as any} bold>
                  {String(row.value).padStart(4)}
                </Text>
              </Box>
              <ProgressBar
                value={row.value}
                max={stats.total}
                width={16}
                color={row.color}
                showPercent
              />
            </Box>
          ))}
        </Box>
      </Box>

      {/* ── System Hygiene & Velocity Footer ────────────────────────────────── */}
      <Box
        borderStyle="round"
        borderColor="gray"
        paddingX={2}
        paddingY={0}
        justifyContent="space-between"
      >
        <Text color="gray">
          Health:{' '}
          <Text color={stats.overdue === 0 ? 'green' : 'yellow'} bold>
            {stats.overdue === 0 ? 'Optimal · All tasks on track' : `Attention · ${stats.overdue} tasks overdue`}
          </Text>
        </Text>
        <Text color="gray">
          Storage: <Text color="cyan">{tasks.length} local records</Text> · Sync ready
        </Text>
      </Box>
    </Box>
  );
}

export function registerStats(program: Command): void {
  program
    .command('stats')
    .description('View task analytics, completion rates, and priority breakdown')
    .option('-l, --live', 'Keep dashboard open with real-time updates', false)
    .action((options: { live?: boolean }) => {
      render(React.createElement(StatsUI, { live: options.live }));
    });
}
