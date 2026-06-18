// ─── Task Types ──────────────────────────────────────────────────────────────

export type Priority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export interface Task {
  id: string;               // UUID v4, generated client-side
  description: string;
  priority: Priority;
  status: TaskStatus;
  tags: string[];
  due_date?: string;        // ISO 8601 datetime string
  created_at: string;       // ISO 8601
  updated_at: string;       // ISO 8601
  completed_at?: string;    // ISO 8601
  completion_note?: string;
  device_id: string;
  vector_clock: VectorClock;
}

export interface VectorClock {
  [deviceId: string]: number;
}

// ─── Encryption Types ─────────────────────────────────────────────────────────

export interface EncryptedBlob {
  version: '1';
  salt: string;       // Base64 (16 bytes)
  iv: string;         // Base64 (16 bytes)
  ciphertext: string; // Base64
  authTag: string;    // Base64 (16 bytes)
}

export interface TaskBundle {
  tasks: Task[];
  schema_version: '1';
  exported_at: string; // ISO 8601
}

// ─── Auth Types ───────────────────────────────────────────────────────────────

export interface Credentials {
  api_url: string;
  email: string;
  access_token?: string;
  refresh_token?: string;
  expires_at?: number; // Unix timestamp (seconds)
  device_id?: string;
  password?: string;
}

export interface AuthInfo {
  email: string;
  deviceId: string;
  accessToken: string;
  apiUrl: string;
  expiresAt: number;
  password?: string;
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: {
    id: string;
    email: string;
    display_name?: string;
  };
}

// ─── API Types ────────────────────────────────────────────────────────────────

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface SyncMetadata {
  user_id: string;
  device_id: string;
  file_id: string;
  checksum: string;
  updated_at: string;
}

// ─── Storage Types ────────────────────────────────────────────────────────────

export interface LocalStore {
  tasks: Task[];
  sync_queue: SyncQueueItem[];
  last_synced_at?: string;
}

export interface SyncQueueItem {
  id: string;
  operation: 'add' | 'update' | 'delete';
  task_id: string;
  created_at: string;
}
