import { homedir } from 'os';
import { join } from 'path';
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'fs';
import { randomUUID } from 'node:crypto';
import type { Task, LocalStore, SyncQueueItem } from './types.js';
import { ZIPHRO_DIR } from './auth.js';

const STORE_FILE = join(ZIPHRO_DIR, 'tasks.json');

// ─── Defaults ────────────────────────────────────────────────────────────────

function defaultStore(): LocalStore {
  return { tasks: [], sync_queue: [] };
}

// ─── Read / Write (SEC-04: Atomic writes with POSIX 0o700/0o600 permissions) ───

function ensureDir(): void {
  if (!existsSync(ZIPHRO_DIR)) {
    mkdirSync(ZIPHRO_DIR, { recursive: true, mode: 0o700 });
  }
}

/**
 * Hardened atomic file writer (SEC-04).
 * Writes to a unique temp file with mode 0o600 and atomically renames it,
 * preventing store corruption from interrupted writes.
 */
export function writeStoreSecurely(storeDir: string, storePath: string, data: unknown): void {
  ensureDir();
  const tmpPath = join(storeDir, `.store.${process.pid}.${Date.now()}.tmp`);
  writeFileSync(tmpPath, JSON.stringify(data, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  renameSync(tmpPath, storePath);
}

function readStore(): LocalStore {
  ensureDir();
  if (!existsSync(STORE_FILE)) return defaultStore();
  try {
    return JSON.parse(readFileSync(STORE_FILE, 'utf8')) as LocalStore;
  } catch {
    return defaultStore();
  }
}

function writeStore(store: LocalStore): void {
  writeStoreSecurely(ZIPHRO_DIR, STORE_FILE, store);
}

// ─── Task Operations ─────────────────────────────────────────────────────────

export function getAllTasks(): Task[] {
  return readStore().tasks;
}

export function replaceTasks(tasks: Task[]): void {
  const store = readStore();
  store.tasks = tasks;
  writeStore(store);
}

export function getTask(id: string): Task | undefined {
  const matches = readStore().tasks.filter((t) => t.id === id || t.id.startsWith(id));
  if (matches.length > 1) {
    const list = matches.map((t) => `${t.id.substring(0, 8)} ("${t.description}")`).join(', ');
    throw new Error(`Ambiguous ID "${id}". Matches multiple tasks: ${list}`);
  }
  return matches[0];
}

export function insertTask(task: Task): void {
  const store = readStore();
  store.tasks.push(task);
  queueOperation(store, 'add', task.id);
  writeStore(store);
}

export function updateTask(id: string, updates: Partial<Task>): Task | null {
  const store = readStore();
  const matches = store.tasks.filter((t) => t.id === id || t.id.startsWith(id));
  if (matches.length === 0) return null;
  if (matches.length > 1) {
    const list = matches.map((t) => `${t.id.substring(0, 8)} ("${t.description}")`).join(', ');
    throw new Error(`Ambiguous ID "${id}". Matches multiple tasks: ${list}`);
  }

  const targetId = matches[0].id;
  const idx = store.tasks.findIndex((t) => t.id === targetId);

  store.tasks[idx] = {
    ...store.tasks[idx],
    ...updates,
    updated_at: new Date().toISOString(),
  };
  queueOperation(store, 'update', store.tasks[idx].id);
  writeStore(store);
  return store.tasks[idx];
}

export function deleteTask(id: string): boolean {
  const store = readStore();
  const matches = store.tasks.filter((t) => t.id === id || t.id.startsWith(id));
  if (matches.length === 0) return false;
  if (matches.length > 1) {
    const list = matches.map((t) => `${t.id.substring(0, 8)} ("${t.description}")`).join(', ');
    throw new Error(`Ambiguous ID "${id}". Matches multiple tasks: ${list}`);
  }

  const targetId = matches[0].id;
  const idx = store.tasks.findIndex((t) => t.id === targetId);

  const taskId = store.tasks[idx].id;
  store.tasks.splice(idx, 1);
  queueOperation(store, 'delete', taskId);
  writeStore(store);
  return true;
}

// ─── Sync Queue ───────────────────────────────────────────────────────────────

function queueOperation(
  store: LocalStore,
  operation: SyncQueueItem['operation'],
  taskId: string,
): void {
  store.sync_queue.push({
    id: randomUUID(),
    operation,
    task_id: taskId,
    created_at: new Date().toISOString(),
  });
}

export function clearSyncQueue(): void {
  const store = readStore();
  store.sync_queue = [];
  store.last_synced_at = new Date().toISOString();
  writeStore(store);
}

export function getSyncQueue(): SyncQueueItem[] {
  return readStore().sync_queue;
}

export function getLastSyncedAt(): string | undefined {
  return readStore().last_synced_at;
}

// ─── Filter Helpers ───────────────────────────────────────────────────────────

export interface TaskFilter {
  status?: string;
  priority?: string;
  tags?: string[];
}

export function filterTasks(filter: TaskFilter): Task[] {
  let tasks = getAllTasks();

  if (filter.status && filter.status !== 'all') {
    tasks = tasks.filter((t) => t.status === filter.status);
  }
  if (filter.priority && filter.priority !== 'all') {
    tasks = tasks.filter((t) => t.priority === filter.priority);
  }
  if (filter.tags && filter.tags.length > 0) {
    tasks = tasks.filter((t) =>
      filter.tags!.some((tag) => t.tags.includes(tag)),
    );
  }

  return tasks;
}

// ─── Stats ────────────────────────────────────────────────────────────────────

export interface TaskStats {
  total: number;
  pending: number;
  in_progress: number;
  completed: number;
  high_priority: number;
  medium_priority: number;
  low_priority: number;
  overdue: number;
  completion_rate: number;
}

export function computeStats(): TaskStats {
  const tasks = getAllTasks();
  const now = new Date();

  const pending = tasks.filter((t) => t.status === 'pending').length;
  const in_progress = tasks.filter((t) => t.status === 'in_progress').length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const overdue = tasks.filter(
    (t) =>
      t.due_date &&
      t.status !== 'completed' &&
      new Date(t.due_date) < now,
  ).length;

  return {
    total: tasks.length,
    pending,
    in_progress,
    completed,
    high_priority: tasks.filter((t) => t.priority === 'high').length,
    medium_priority: tasks.filter((t) => t.priority === 'medium').length,
    low_priority: tasks.filter((t) => t.priority === 'low').length,
    overdue,
    completion_rate:
      tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0,
  };
}
