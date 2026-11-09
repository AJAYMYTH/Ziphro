import type { Task, VectorClock } from '@taskair/types';

export type ClockComparison = 'equal' | 'greater' | 'less' | 'concurrent';

/**
 * Compare two vector clocks partially.
 *
 * - 'greater': a dominates b (a >= b for all devices, and a > b for at least one)
 * - 'less': b dominates a (a <= b for all devices, and a < b for at least one)
 * - 'equal': identical across all devices
 * - 'concurrent': neither dominates (a conflict occurred)
 */
export function compareClocks(a: VectorClock = {}, b: VectorClock = {}): ClockComparison {
  const devices = new Set([...Object.keys(a), ...Object.keys(b)]);
  let hasGreater = false;
  let hasLess = false;

  for (const device of devices) {
    const valA = a[device] ?? 0;
    const valB = b[device] ?? 0;

    if (valA > valB) hasGreater = true;
    if (valA < valB) hasLess = true;
  }

  if (hasGreater && hasLess) return 'concurrent';
  if (hasGreater) return 'greater';
  if (hasLess) return 'less';
  return 'equal';
}

/**
 * Merges two vector clocks by taking the pointwise maximum for each device.
 */
export function mergeClocks(a: VectorClock = {}, b: VectorClock = {}): VectorClock {
  const result: VectorClock = { ...a };
  for (const [device, val] of Object.entries(b)) {
    result[device] = Math.max(result[device] ?? 0, val);
  }
  return result;
}

/**
 * Increments the vector clock for the specified device ID.
 */
export function incrementClock(clock: VectorClock = {}, deviceId: string): VectorClock {
  return {
    ...clock,
    [deviceId]: (clock[deviceId] ?? 0) + 1,
  };
}

/**
 * Deterministically merges two Task objects (local vs remote)
 * using Vector Clock ordering with Last-Write-Wins (LWW) timestamp tie-breaking.
 */
export function mergeSingleTask(local: Task, remote: Task): Task {
  const comp = compareClocks(local.vector_clock, remote.vector_clock);
  const mergedClock = mergeClocks(local.vector_clock, remote.vector_clock);

  let winner: Task;

  if (comp === 'greater') {
    winner = local;
  } else if (comp === 'less') {
    winner = remote;
  } else {
    // Concurrent or equal: tie-break using updated_at ISO timestamp
    const localTime = new Date(local.updated_at).getTime() || 0;
    const remoteTime = new Date(remote.updated_at).getTime() || 0;

    if (localTime > remoteTime) {
      winner = local;
    } else if (remoteTime > localTime) {
      winner = remote;
    } else {
      // Identical timestamps: deterministic tie-break using device_id or id
      winner = (local.device_id || '') >= (remote.device_id || '') ? local : remote;
    }
  }

  return {
    ...winner,
    vector_clock: mergedClock,
  };
}

/**
 * Merges two task sets (local & remote) deterministically.
 * Supports tombstone deletes and produces a conflict-free consolidated list.
 */
export function mergeTasks(
  localTasks: Task[],
  remoteTasks: Task[],
  _currentDeviceId?: string
): Task[] {
  const map = new Map<string, Task>();

  // Add all local tasks
  for (const task of localTasks) {
    if (task && task.id) {
      map.set(task.id, task);
    }
  }

  // Merge with remote tasks
  for (const remote of remoteTasks) {
    if (!remote || !remote.id) continue;

    const existing = map.get(remote.id);
    if (!existing) {
      map.set(remote.id, remote);
    } else {
      map.set(remote.id, mergeSingleTask(existing, remote));
    }
  }

  // Filter out soft-deleted (tombstoned) tasks if marked deleted
  const merged: Task[] = [];
  for (const task of map.values()) {
    if (!task.deleted) {
      merged.push(task);
    }
  }

  // Sort deterministically by updated_at descending, then id
  return merged.sort((a, b) => {
    const timeA = new Date(a.updated_at).getTime() || 0;
    const timeB = new Date(b.updated_at).getTime() || 0;
    if (timeB !== timeA) return timeB - timeA;
    return a.id.localeCompare(b.id);
  });
}
