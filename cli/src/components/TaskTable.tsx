import React from 'react';
import { Box, Text } from 'ink';
import type { Task, Priority, TaskStatus } from '../lib/types.js';

// ─── Color Helpers ────────────────────────────────────────────────────────────

function priorityColor(p: Priority): string {
  return { high: 'red', medium: 'yellow', low: 'green' }[p] ?? 'white';
}

function statusColor(s: TaskStatus): string {
  return {
    pending: 'white',
    in_progress: 'cyan',
    completed: 'green',
  }[s] ?? 'white';
}

function statusLabel(s: TaskStatus): string {
  return {
    pending: 'PENDING',
    in_progress: 'IN PROG',
    completed: 'DONE',
  }[s] ?? s;
}

function truncate(str: string, max: number): string {
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isOverdue(task: Task): boolean {
  if (!task.due_date || task.status === 'completed') return false;
  return new Date(task.due_date) < new Date();
}

// ─── Task Table ───────────────────────────────────────────────────────────────

const COL_WIDTHS = {
  id: 8,
  desc: 38,
  priority: 8,
  status: 8,
  due: 12,
  tags: 16,
};

function TableRow({ task }: { task: Task }): React.ReactElement {
  const overdue = isOverdue(task);
  const id = task.id.slice(0, COL_WIDTHS.id);
  const desc = truncate(task.description, COL_WIDTHS.desc);
  const tags = task.tags.length > 0 ? task.tags.slice(0, 2).join(',') : '—';

  return (
    <Box>
      <Text color="gray">│ </Text>
      <Text color="cyan" dimColor>
        {id.padEnd(COL_WIDTHS.id)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color={overdue ? 'red' : 'white'}>
        {desc.padEnd(COL_WIDTHS.desc)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color={priorityColor(task.priority) as any} bold>
        {task.priority.toUpperCase().padEnd(COL_WIDTHS.priority)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color={statusColor(task.status) as any}>
        {statusLabel(task.status).padEnd(COL_WIDTHS.status)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color={overdue ? 'red' : 'gray'}>
        {formatDate(task.due_date).padEnd(COL_WIDTHS.due)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color="#7B61FF">{truncate(tags, COL_WIDTHS.tags).padEnd(COL_WIDTHS.tags)}</Text>
      <Text color="gray"> │</Text>
    </Box>
  );
}

function Separator(): React.ReactElement {
  const line =
    '├─' +
    '─'.repeat(COL_WIDTHS.id) +
    '─┼─' +
    '─'.repeat(COL_WIDTHS.desc) +
    '─┼─' +
    '─'.repeat(COL_WIDTHS.priority) +
    '─┼─' +
    '─'.repeat(COL_WIDTHS.status) +
    '─┼─' +
    '─'.repeat(COL_WIDTHS.due) +
    '─┼─' +
    '─'.repeat(COL_WIDTHS.tags) +
    '─┤';
  return <Text color="gray">{line}</Text>;
}

function TopBorder(): React.ReactElement {
  const line =
    '╭─' +
    '─'.repeat(COL_WIDTHS.id) +
    '─┬─' +
    '─'.repeat(COL_WIDTHS.desc) +
    '─┬─' +
    '─'.repeat(COL_WIDTHS.priority) +
    '─┬─' +
    '─'.repeat(COL_WIDTHS.status) +
    '─┬─' +
    '─'.repeat(COL_WIDTHS.due) +
    '─┬─' +
    '─'.repeat(COL_WIDTHS.tags) +
    '─╮';
  return <Text color="gray">{line}</Text>;
}

function BottomBorder(): React.ReactElement {
  const line =
    '╰─' +
    '─'.repeat(COL_WIDTHS.id) +
    '─┴─' +
    '─'.repeat(COL_WIDTHS.desc) +
    '─┴─' +
    '─'.repeat(COL_WIDTHS.priority) +
    '─┴─' +
    '─'.repeat(COL_WIDTHS.status) +
    '─┴─' +
    '─'.repeat(COL_WIDTHS.due) +
    '─┴─' +
    '─'.repeat(COL_WIDTHS.tags) +
    '─╯';
  return <Text color="gray">{line}</Text>;
}

function Header(): React.ReactElement {
  return (
    <Box>
      <Text color="gray">│ </Text>
      <Text color="#7B61FF" bold>
        {'ID'.padEnd(COL_WIDTHS.id)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color="#7B61FF" bold>
        {'DESCRIPTION'.padEnd(COL_WIDTHS.desc)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color="#7B61FF" bold>
        {'PRIORITY'.padEnd(COL_WIDTHS.priority)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color="#7B61FF" bold>
        {'STATUS'.padEnd(COL_WIDTHS.status)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color="#7B61FF" bold>
        {'DUE DATE'.padEnd(COL_WIDTHS.due)}
      </Text>
      <Text color="gray"> │ </Text>
      <Text color="#7B61FF" bold>
        {'TAGS'.padEnd(COL_WIDTHS.tags)}
      </Text>
      <Text color="gray"> │</Text>
    </Box>
  );
}

interface TaskTableProps {
  tasks: Task[];
}

export function TaskTable({ tasks }: TaskTableProps): React.ReactElement {
  if (tasks.length === 0) {
    return (
      <Box flexDirection="column" paddingY={1}>
        <Text color="gray">  No tasks found. Run </Text>
        <Text color="cyan">taskair add "description"</Text>
        <Text color="gray"> to create one.</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column">
      <TopBorder />
      <Header />
      <Separator />
      {tasks.map((task, i) => (
        <React.Fragment key={task.id}>
          <TableRow task={task} />
          {i < tasks.length - 1 && <Separator />}
        </React.Fragment>
      ))}
      <BottomBorder />
      <Box marginTop={1}>
        <Text color="gray">  {tasks.length} task{tasks.length !== 1 ? 's' : ''} </Text>
        <Text color="cyan">
          · {tasks.filter((t) => t.status === 'completed').length} completed
        </Text>
        <Text color="gray">
          {' '}· {tasks.filter(isOverdue).length} overdue
        </Text>
      </Box>
    </Box>
  );
}

// ─── Compact View ─────────────────────────────────────────────────────────────

export function TaskCompact({ tasks }: TaskTableProps): React.ReactElement {
  if (tasks.length === 0) {
    return <Text color="gray">No tasks found.</Text>;
  }

  return (
    <Box flexDirection="column">
      {tasks.map((task) => {
        const overdue = isOverdue(task);
        return (
          <Box key={task.id} marginBottom={0}>
            <Text color="cyan" dimColor>
              {task.id.slice(0, 8)}{' '}
            </Text>
            <Text color={priorityColor(task.priority) as any} bold>
              [{task.priority.slice(0, 1).toUpperCase()}]{' '}
            </Text>
            <Text color={overdue ? 'red' : 'white'}>
              {truncate(task.description, 50)}{' '}
            </Text>
            <Text color="gray">
              {task.status === 'completed' ? '✓' : task.status === 'in_progress' ? '⟳' : '○'}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}
