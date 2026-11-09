import { describe, it, expect } from 'vitest';
import {
  compareClocks,
  mergeClocks,
  incrementClock,
  mergeTasks,
  mergeSingleTask,
} from '../packages/crdt/src/index.js';
import type { Task } from '@taskair/types';

describe('Deterministic Vector Clock & CRDT Merge Engine (@taskair/crdt)', () => {
  it('correctly compares vector clocks (dominance vs concurrency)', () => {
    expect(compareClocks({ a: 1 }, { a: 1 })).toBe('equal');
    expect(compareClocks({ a: 2, b: 1 }, { a: 1, b: 1 })).toBe('greater');
    expect(compareClocks({ a: 1, b: 1 }, { a: 2, b: 1 })).toBe('less');
    expect(compareClocks({ a: 2, b: 1 }, { a: 1, b: 2 })).toBe('concurrent');
    expect(compareClocks({}, { a: 1 })).toBe('less');
    expect(compareClocks({ a: 1 }, {})).toBe('greater');
  });

  it('merges vector clocks pointwise', () => {
    const clockA = { cli: 3, web: 1 };
    const clockB = { cli: 2, mcp: 4 };
    const merged = mergeClocks(clockA, clockB);

    expect(merged).toEqual({
      cli: 3,
      web: 1,
      mcp: 4,
    });
  });

  it('increments clock for a given device', () => {
    const clock = { cli: 1 };
    const next = incrementClock(clock, 'cli');
    expect(next).toEqual({ cli: 2 });

    const newDevice = incrementClock(clock, 'web');
    expect(newDevice).toEqual({ cli: 1, web: 1 });
  });

  it('merges tasks where one dominating clock wins', () => {
    const localTask: Task = {
      id: 'task-1',
      description: 'Older version',
      priority: 'low',
      status: 'pending',
      tags: [],
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      device_id: 'cli',
      vector_clock: { cli: 1 },
    };

    const remoteTask: Task = {
      id: 'task-1',
      description: 'Newer version from web',
      priority: 'high',
      status: 'in_progress',
      tags: ['work'],
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T01:00:00.000Z',
      device_id: 'web',
      vector_clock: { cli: 1, web: 1 },
    };

    const result = mergeSingleTask(localTask, remoteTask);
    expect(result.description).toBe('Newer version from web');
    expect(result.priority).toBe('high');
    expect(result.status).toBe('in_progress');
    expect(result.vector_clock).toEqual({ cli: 1, web: 1 });
  });

  it('breaks concurrent vector clock ties deterministically with Last-Write-Wins (LWW)', () => {
    const taskA: Task = {
      id: 'task-1',
      description: 'Modified on CLI',
      priority: 'medium',
      status: 'in_progress',
      tags: [],
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T02:00:00.000Z', // newer
      device_id: 'cli',
      vector_clock: { cli: 2, web: 1 },
    };

    const taskB: Task = {
      id: 'task-1',
      description: 'Modified on Web concurrently',
      priority: 'high',
      status: 'completed',
      tags: [],
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T01:30:00.000Z', // older
      device_id: 'web',
      vector_clock: { cli: 1, web: 2 },
    };

    // A is newer than B in updated_at timestamp, so A wins
    const result = mergeSingleTask(taskA, taskB);
    expect(result.description).toBe('Modified on CLI');
    expect(result.vector_clock).toEqual({ cli: 2, web: 2 });
  });

  it('merges multi-device task sets without loss of independent tasks', () => {
    const localTasks: Task[] = [
      {
        id: 'task-1',
        description: 'Task 1 local',
        priority: 'low',
        status: 'pending',
        tags: [],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        device_id: 'cli',
        vector_clock: { cli: 1 },
      },
      {
        id: 'task-2',
        description: 'Task 2 only on CLI',
        priority: 'high',
        status: 'pending',
        tags: [],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        device_id: 'cli',
        vector_clock: { cli: 1 },
      },
    ];

    const remoteTasks: Task[] = [
      {
        id: 'task-1',
        description: 'Task 1 updated remotely',
        priority: 'high',
        status: 'completed',
        tags: ['done'],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T05:00:00Z',
        device_id: 'web',
        vector_clock: { cli: 1, web: 2 },
      },
      {
        id: 'task-3',
        description: 'Task 3 added from MCP',
        priority: 'medium',
        status: 'pending',
        tags: ['mcp'],
        created_at: '2026-01-01T02:00:00Z',
        updated_at: '2026-01-01T02:00:00Z',
        device_id: 'mcp',
        vector_clock: { mcp: 1 },
      },
    ];

    const merged = mergeTasks(localTasks, remoteTasks, 'cli');

    expect(merged.length).toBe(3);
    const task1 = merged.find((t) => t.id === 'task-1');
    const task2 = merged.find((t) => t.id === 'task-2');
    const task3 = merged.find((t) => t.id === 'task-3');

    expect(task1?.description).toBe('Task 1 updated remotely');
    expect(task1?.status).toBe('completed');
    expect(task2?.description).toBe('Task 2 only on CLI');
    expect(task3?.description).toBe('Task 3 added from MCP');
  });
});
