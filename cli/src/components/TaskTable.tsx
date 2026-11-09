import React from 'react';
import { Box, Text } from 'ink';
import type { Task, Priority, TaskStatus } from '../lib/types.js';
import { BRAND } from '../lib/theme.js';

// ─── Status & Priority Helpers ────────────────────────────────────────────────

interface Badge {
  icon: string;
  label: string;
  color: string;
}

function priorityBadge(p: Priority): Badge {
  switch (p) {
    case 'high':
      return { icon: '●', label: 'HIGH', color: BRAND.error };
    case 'medium':
      return { icon: '▲', label: 'MED ', color: BRAND.warning };
    case 'low':
      return { icon: '◆', label: 'LOW ', color: BRAND.success };
    default:
      return { icon: '○', label: 'NONE', color: BRAND.muted };
  }
}

function statusBadge(s: TaskStatus): Badge {
  switch (s) {
    case 'completed':
      return { icon: '✓', label: 'DONE', color: BRAND.success };
    case 'in_progress':
      return { icon: '⟳', label: 'IN PROG', color: BRAND.info };
    case 'pending':
    default:
      return { icon: '○', label: 'PENDING', color: BRAND.subtle };
  }
}

function truncate(str: string, max: number): string {
  if (!str) return '';
  if (str.length <= max) return str;
  return str.slice(0, Math.max(1, max - 1)) + '…';
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${m}-${day}`;
  } catch {
    return '—';
  }
}

export function isOverdue(task: Task): boolean {
  if (!task.due_date || task.status === 'completed') return false;
  try {
    const due = new Date(task.due_date).getTime();
    return !isNaN(due) && due < Date.now();
  } catch {
    return false;
  }
}

// ─── Responsive Column Calculation ────────────────────────────────────────────

export interface ColumnConfig {
  id: 'id' | 'desc' | 'priority' | 'status' | 'due' | 'tags';
  header: string;
  width: number;
}

export function getResponsiveColumns(totalCols?: number): ColumnConfig[] {
  const terminalWidth = totalCols || process.stdout?.columns || 80;
  // Account for Ink root container padding (2 cols on each side)
  const effectiveWidth = Math.max(54, terminalWidth - 4);

  // Column base specifications
  const colId: ColumnConfig = { id: 'id', header: 'ID', width: 11 };
  const colPriority: ColumnConfig = { id: 'priority', header: 'PRIORITY', width: 8 };
  const colStatus: ColumnConfig = { id: 'status', header: 'STATUS', width: 11 };
  const colDue: ColumnConfig = { id: 'due', header: 'DUE', width: 7 };
  const colTags: ColumnConfig = { id: 'tags', header: 'TAGS', width: 12 };

  // Tier 1: Wide screen (>= 92 cols) — Show all columns including tags
  if (effectiveWidth >= 92) {
    const fixedTotal = colId.width + colPriority.width + colStatus.width + colDue.width + colTags.width; // 49
    const borders = 6 * 3 + 1; // 19
    const descWidth = Math.max(20, effectiveWidth - (fixedTotal + borders));
    return [
      colId,
      { id: 'desc', header: 'TASK DESCRIPTION', width: descWidth },
      colPriority,
      colStatus,
      colDue,
      colTags,
    ];
  }

  // Tier 2: Medium screen (72 to 91 cols) — Hide tags, preserve due date
  if (effectiveWidth >= 72) {
    const fixedTotal = colId.width + colPriority.width + colStatus.width + colDue.width; // 37
    const borders = 5 * 3 + 1; // 16
    const descWidth = Math.max(18, effectiveWidth - (fixedTotal + borders));
    return [
      colId,
      { id: 'desc', header: 'TASK DESCRIPTION', width: descWidth },
      colPriority,
      colStatus,
      colDue,
    ];
  }

  // Tier 3: Compact screen (< 72 cols) — Hide tags and due date
  const fixedTotal = colId.width + colPriority.width + colStatus.width; // 30
  const borders = 4 * 3 + 1; // 13
  const descWidth = Math.max(14, effectiveWidth - (fixedTotal + borders));
  return [
    colId,
    { id: 'desc', header: 'TASK DESCRIPTION', width: descWidth },
    colPriority,
    colStatus,
  ];
}

// ─── Component ────────────────────────────────────────────────────────────────

export interface TaskTableProps {
  tasks: Task[];
  selectedIndex?: number;
  maxRows?: number;
  terminalWidth?: number;
}

export function TaskTable({
  tasks,
  selectedIndex,
  maxRows = 12,
  terminalWidth,
}: TaskTableProps): React.ReactElement {
  const cols = getResponsiveColumns(terminalWidth);
  const borderColor = BRAND.border;
  const headerColor = BRAND.white;

  // Empty State
  if (tasks.length === 0) {
    const width = Math.max(50, cols.reduce((sum, c) => sum + c.width + 3, 1));
    return (
      <Box flexDirection="column" marginY={1}>
        <Text color={borderColor}>┌{'─'.repeat(width - 2)}┐</Text>
        <Box>
          <Text color={borderColor}>│ </Text>
          <Text color={BRAND.muted}>○ No tasks found matching the current filter.</Text>
          <Text color={borderColor}>{' '.repeat(Math.max(0, width - 47))}│</Text>
        </Box>
        <Box>
          <Text color={borderColor}>│ </Text>
          <Text color={BRAND.orange}>  Press [a] to create a new task or [f] to switch filters.</Text>
          <Text color={borderColor}>{' '.repeat(Math.max(0, width - 60))}│</Text>
        </Box>
        <Text color={borderColor}>└{'─'.repeat(width - 2)}┘</Text>
      </Box>
    );
  }

  // Windowed pagination for smooth scrolling in terminal viewports
  let displayTasks = tasks;
  let startIndex = 0;
  if (tasks.length > maxRows) {
    const curr = selectedIndex ?? 0;
    const half = Math.floor(maxRows / 2);
    startIndex = Math.max(0, Math.min(curr - half, tasks.length - maxRows));
    displayTasks = tasks.slice(startIndex, startIndex + maxRows);
  }

  // Border string generators
  const topBorder = '┌' + cols.map((c) => '─'.repeat(c.width + 2)).join('┬') + '┐';
  const headerSeparator = '├' + cols.map((c) => '─'.repeat(c.width + 2)).join('┼') + '┤';
  const bottomBorder = '└' + cols.map((c) => '─'.repeat(c.width + 2)).join('┴') + '┘';

  const colMap = new Map(cols.map((c) => [c.id, c.width]));
  const hasDue = colMap.has('due');
  const hasTags = colMap.has('tags');

  const wId = colMap.get('id') ?? 11;
  const wDesc = colMap.get('desc') ?? 24;
  const wPriority = colMap.get('priority') ?? 8;
  const wStatus = colMap.get('status') ?? 11;
  const wDue = colMap.get('due') ?? 7;
  const wTags = colMap.get('tags') ?? 12;

  return (
    <Box flexDirection="column">
      {/* ── Top Border ──────────────────────────────────────────────────────── */}
      <Text color={borderColor}>{topBorder}</Text>

      {/* ── Header Row ──────────────────────────────────────────────────────── */}
      <Box>
        <Text color={borderColor}>│ </Text>
        <Text color={headerColor} bold>{'ID'.padEnd(wId)}</Text>
        <Text color={borderColor}> │ </Text>
        <Text color={headerColor} bold>{'TASK DESCRIPTION'.padEnd(wDesc)}</Text>
        <Text color={borderColor}> │ </Text>
        <Text color={headerColor} bold>{'PRIORITY'.padEnd(wPriority)}</Text>
        <Text color={borderColor}> │ </Text>
        <Text color={headerColor} bold>{'STATUS'.padEnd(wStatus)}</Text>
        {hasDue && (
          <>
            <Text color={borderColor}> │ </Text>
            <Text color={headerColor} bold>{'DUE'.padEnd(wDue)}</Text>
          </>
        )}
        {hasTags && (
          <>
            <Text color={borderColor}> │ </Text>
            <Text color={headerColor} bold>{'TAGS'.padEnd(wTags)}</Text>
          </>
        )}
        <Text color={borderColor}> │</Text>
      </Box>

      {/* ── Header Separator ────────────────────────────────────────────────── */}
      <Text color={borderColor}>{headerSeparator}</Text>

      {/* ── Data Rows (Clean without row-by-row separator artifacts) ────────── */}
      {displayTasks.map((task, localIdx) => {
        const actualIdx = startIndex + localIdx;
        const isSelected = selectedIndex !== undefined && actualIdx === selectedIndex;
        const overdue = isOverdue(task);
        const pBadge = priorityBadge(task.priority);
        const sBadge = statusBadge(task.status);

        const cursor = isSelected ? '▸ ' : '  ';
        const idText = task.id.slice(0, 8);
        const idFormatted = idText.padEnd(wId - 2);

        const descText = truncate(task.description, wDesc).padEnd(wDesc);
        const pText = `${pBadge.icon} ${pBadge.label}`.padEnd(wPriority);
        const sText = `${sBadge.icon} ${sBadge.label}`.padEnd(wStatus);
        const dueDate = formatDate(task.due_date);
        const dueText = (overdue ? `! ${dueDate}` : dueDate).padEnd(wDue);

        const tagContent =
          task.tags.length > 0
            ? truncate(task.tags.map((t) => `#${t}`).join(' '), wTags)
            : '—';
        const tagText = tagContent.padEnd(wTags);

        return (
          <Box key={task.id}>
            <Text color={borderColor}>│ </Text>
            {/* Cursor & ID */}
            <Text color={isSelected ? BRAND.orange : BRAND.muted} bold={isSelected}>
              {cursor}
            </Text>
            <Text color={isSelected ? BRAND.white : BRAND.muted} bold={isSelected}>
              {idFormatted}
            </Text>
            <Text color={borderColor}> │ </Text>

            {/* Description */}
            <Text
              color={
                isSelected
                  ? BRAND.white
                  : task.status === 'completed'
                  ? BRAND.muted
                  : overdue
                  ? BRAND.error
                  : '#e5e5ea'
              }
              bold={isSelected}
            >
              {descText}
            </Text>
            <Text color={borderColor}> │ </Text>

            {/* Priority */}
            <Text color={pBadge.color} bold={task.priority === 'high' || isSelected}>
              {pText}
            </Text>
            <Text color={borderColor}> │ </Text>

            {/* Status */}
            <Text color={sBadge.color} bold={isSelected}>
              {sText}
            </Text>

            {/* Optional Due Date */}
            {hasDue && (
              <>
                <Text color={borderColor}> │ </Text>
                <Text color={overdue ? BRAND.error : BRAND.subtle} bold={overdue}>
                  {dueText}
                </Text>
              </>
            )}

            {/* Optional Tags */}
            {hasTags && (
              <>
                <Text color={borderColor}> │ </Text>
                <Text color={BRAND.tag}>{tagText}</Text>
              </>
            )}

            <Text color={borderColor}> │</Text>
          </Box>
        );
      })}

      {/* ── Bottom Border ───────────────────────────────────────────────────── */}
      <Text color={borderColor}>{bottomBorder}</Text>

      {/* ── Table Footer Summary ────────────────────────────────────────────── */}
      <Box marginTop={0} paddingX={1} justifyContent="space-between">
        <Box gap={1}>
          <Text color={BRAND.muted}>Total:</Text>
          <Text color={BRAND.white} bold>{tasks.length}</Text>
          <Text color={BRAND.muted}>· Completed:</Text>
          <Text color={BRAND.success} bold>
            {tasks.filter((t) => t.status === 'completed').length}
          </Text>
          <Text color={BRAND.muted}>· Overdue:</Text>
          <Text color={tasks.some(isOverdue) ? BRAND.error : BRAND.muted} bold>
            {tasks.filter(isOverdue).length}
          </Text>
          {tasks.length > maxRows && (
            <Text color={BRAND.warning}>
              {' '}(Showing {startIndex + 1}–{Math.min(startIndex + maxRows, tasks.length)})
            </Text>
          )}
        </Box>
        {selectedIndex !== undefined && tasks.length > 0 && (
          <Text color={BRAND.muted}>
            Item {selectedIndex + 1} of {tasks.length}
          </Text>
        )}
      </Box>
    </Box>
  );
}

// ─── Compact View (for -f compact) ────────────────────────────────────────────

export function TaskCompact({ tasks, selectedIndex }: TaskTableProps): React.ReactElement {
  if (tasks.length === 0) {
    return <Text color={BRAND.muted}>No tasks found.</Text>;
  }

  return (
    <Box flexDirection="column" borderStyle="round" borderColor={BRAND.border} paddingX={1} paddingY={0}>
      {tasks.map((task, i) => {
        const overdue = isOverdue(task);
        const pBadge = priorityBadge(task.priority);
        const sBadge = statusBadge(task.status);
        const isSelected = selectedIndex !== undefined && selectedIndex === i;

        return (
          <Box key={task.id} marginBottom={0}>
            <Text color={isSelected ? BRAND.orange : BRAND.muted}>
              {isSelected ? '▸ ' : '  '}
            </Text>
            <Text color={BRAND.muted}>
              {task.id.slice(0, 8)}{' '}
            </Text>
            <Text color={pBadge.color} bold>
              [{task.priority.slice(0, 1).toUpperCase()}]{' '}
            </Text>
            <Text
              color={task.status === 'completed' ? BRAND.muted : isSelected ? BRAND.white : overdue ? BRAND.error : '#e5e5ea'}
              bold={isSelected}
            >
              {truncate(task.description, 45)}{' '}
            </Text>
            <Text color={sBadge.color}>
              {sBadge.icon}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}
