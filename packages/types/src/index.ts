// ─── Task Types ──────────────────────────────────────────────────────────────

export type Priority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export interface VectorClock {
  [deviceId: string]: number;
}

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
  notes?: string;
  device_id: string;
  vector_clock: VectorClock;
  deleted?: boolean;        // Tombstone support for distributed CRDT deletions
}

export interface TaskBundle {
  tasks: Task[];
  schema_version: '1' | '2';
  exported_at: string;      // ISO 8601
}

// ─── Cryptographic & Envelope Types ──────────────────────────────────────────

export interface EncryptedBlob {
  version: '1' | '2';
  iterations?: number;
  salt: string;             // Base64
  iv: string;               // Base64
  ciphertext: string;       // Base64
  authTag: string;          // Base64
  revision?: number;        // Monotonic revision counter for replay/rollback prevention
  aad?: string;             // Optional serialized AAD
}

export interface EnvelopeMetadata {
  userId: string;
  revision: number;         // Monotonically increasing revision counter
  version?: number;
}

export interface DerivedAccountKeys {
  authSecret: string;       // Sent to server for authentication (Base64)
  encKey: Uint8Array;       // Kept strictly on client for AES-256-GCM encryption
}

// ─── Auth Types ───────────────────────────────────────────────────────────────

export interface Credentials {
  api_url: string;
  email: string;
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;      // Unix timestamp (seconds)
  device_id?: string;
  password?: string;
  vault_key?: string;       // Base64 derived encryption key (stored encrypted at rest)
}

export interface AuthInfo {
  email: string;
  deviceId: string;
  accessToken: string;
  apiUrl: string;
  expiresAt: number;
  password?: string;
  vaultKey?: Uint8Array;    // 32-byte derived symmetric key for zero-knowledge vault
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

// ─── API & Sync Metadata ──────────────────────────────────────────────────────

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
  revision?: number;
}

// ─── Storage Provider Interface ───────────────────────────────────────────────

export interface IStorageProvider {
  readonly name: string;
  uploadTaskBundle(
    userId: string,
    encryptedBlob: EncryptedBlob,
    checksum: string,
    revision: number
  ): Promise<string>;
  downloadTaskBundle?(userId: string, fileId: string): Promise<EncryptedBlob | null>;
  deleteTaskBundle?(userId: string, fileId: string): Promise<boolean>;
}

// ─── Local Storage Types (CLI) ────────────────────────────────────────────────

export interface LocalStore {
  tasks: Task[];
  sync_queue: SyncQueueItem[];
  last_synced_at?: string;
  revision?: number;
}

export interface SyncQueueItem {
  id: string;
  operation: 'add' | 'update' | 'delete';
  task_id: string;
  created_at: string;
}
