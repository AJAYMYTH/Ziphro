# Technical Requirements Document (TRD)
## TaskAir — Space-Themed AI-Native Task Management Ecosystem

**Version:** 1.0  
**Status:** Draft  
**Date:** June 16, 2026  
**Document Owner:** Engineering Team

---

## Table of Contents

1. [System Architecture](#1-system-architecture)
2. [Tech Stack](#2-tech-stack)
3. [Monorepo Structure](#3-monorepo-structure)
4. [Data Models](#4-data-models)
5. [Database Schema (Supabase)](#5-database-schema-supabase)
6. [Encryption Architecture](#6-encryption-architecture)
7. [Authentication System](#7-authentication-system)
8. [API Specification](#8-api-specification)
9. [CLI Architecture](#9-cli-architecture)
10. [Web Dashboard Architecture](#10-web-dashboard-architecture)
11. [MCP Server Architecture](#11-mcp-server-architecture)
12. [Sync Engine](#12-sync-engine)
13. [Google Drive Integration](#13-google-drive-integration)
14. [Real-Time Infrastructure (WebSocket)](#14-real-time-infrastructure-websocket)
15. [Deployment Architecture](#15-deployment-architecture)
16. [Testing Strategy](#16-testing-strategy)
17. [Observability & Logging](#17-observability--logging)
18. [Security Requirements](#18-security-requirements)
19. [Environment Variables Reference](#19-environment-variables-reference)
20. [Dependency Decisions (ADRs)](#20-dependency-decisions-adrs)

---

## 1. System Architecture

### 1.1 High-Level Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              USER LAYER                                      │
├──────────────────────┬──────────────────────┬───────────────────────────────┤
│   CLI (Node.js)      │  Web Dashboard       │   AI Agents (Claude, etc.)   │
│   - Ink.js UI        │  (Astro.js + React)  │   - MCP Client               │
│   - Auth tokens      │  - Real-time sync    │   - Task queries             │
│   - Local cache      │  - Space theme UI    │   - Automated tracking       │
└──────────┬───────────┴──────────┬───────────┴──────────────┬────────────────┘
           │                      │                          │
           ▼                      ▼                          ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         API LAYER (Node.js/Express)                          │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐ │
│  │ Auth Service│  │ Task Service│  │ Sync Engine │  │   MCP Server        │ │
│  │ - JWT/CLI   │  │ - CRUD      │  │ - WebSocket │  │   - Tools/Resources │ │
│  │ - Supabase  │  │ - Encrypt   │  │ - Conflict  │  │   - Prompts         │ │
│  └─────────────┘  └─────────────┘  └─────────────┘  └─────────────────────┘ │
└──────────────────────────────┬───────────────────────────────────────────────┘
                               │
           ┌───────────────────┼───────────────────┐
           ▼                   ▼                   ▼
┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐
│   Supabase      │  │  Google Drive   │  │   Encryption    │
│  (User Data)    │  │  (Task Storage) │  │   (E2E/AES-256) │
│  - Credentials  │  │  - Encrypted    │  │   - Client-side │
│  - Profiles     │  │    blobs        │  │   - Key mgmt    │
│  - Metadata     │  │  - Versioning   │  │   - No server   │
│                 │  │                 │  │     access      │
└─────────────────┘  └─────────────────┘  └─────────────────┘
```

### 1.2 Data Flow Summary

```
[User Input]
    ↓
[CLI / Web / MCP Client]
    ↓ (client-side)
[Encrypt with AES-256-GCM using PBKDF2-derived key]
    ↓
[API Layer — receives only encrypted blobs]
    ↓
[Upload encrypted blob → Google Drive]
[Write metadata → Supabase (file_id, checksum, updated_at)]
    ↓
[WebSocket broadcast → other devices]
    ↓
[Other devices download blob → decrypt locally]
```

**Zero-knowledge guarantee:** The API layer, Supabase, and Google Drive never hold plaintext task content or encryption keys.

---

## 2. Tech Stack

| Layer | Technology | Version | Rationale |
|---|---|---|---|
| CLI runtime | Node.js | 20 LTS | Wide compatibility; async I/O; npm ecosystem |
| CLI framework | Commander.js | ^12 | Industry-standard CLI argument parsing |
| CLI UI | Ink.js | ^5 | React for terminal; composable components |
| Web framework | Astro.js | ^4 | Islands architecture; zero JS by default; SSG |
| Web UI | React | ^18 | Ink.js parity; ecosystem for Kanban components |
| Web styling | Tailwind CSS | ^3 | Utility-first; space theme via CSS variables |
| Web animation | Framer Motion | ^11 | Declarative animations for cards/modals |
| Backend | Node.js + Express | ^5 | Familiar; WebSocket-friendly; non-blocking |
| WebSocket | ws | ^8 | Lightweight; no Socket.IO overhead |
| Database | Supabase (PostgreSQL) | Cloud | Managed Postgres + Auth + Row Level Security |
| Storage | Google Drive API | v3 | User-owned storage; versioning; OAuth scopes |
| Encryption (Node) | Node.js `crypto` | built-in | AES-256-GCM; PBKDF2; no external dependency |
| Encryption (Browser) | Web Crypto API | native | Zero-dependency; hardware-accelerated |
| MCP | @modelcontextprotocol/sdk | ^1 | Official SDK; SSE + stdio transports |
| Auth | Supabase Auth + custom JWT | — | Email/password + CLI token flow |
| Monorepo | Turborepo | ^2 | Build caching; cross-package task orchestration |
| Package manager | pnpm | ^9 | Fast; workspace support; disk-efficient |
| Language | TypeScript | ^5.4 | Type safety across all packages |
| Local cache (CLI) | better-sqlite3 | ^9 | Synchronous; fast; zero-config local DB |
| Testing | Vitest | ^1 | Fast; ESM-native; compatible with TS |
| E2E testing | Playwright | ^1 | Web dashboard automation |
| CI | GitHub Actions | — | Free; integrates with npm and Vercel |

---

## 3. Monorepo Structure

```
taskair/
├── apps/
│   ├── cli/                        # Terminal application (npm: taskair)
│   │   ├── src/
│   │   │   ├── commands/           # One file per command
│   │   │   │   ├── add.ts
│   │   │   │   ├── list.ts
│   │   │   │   ├── done.ts
│   │   │   │   ├── remove.ts
│   │   │   │   ├── edit.ts
│   │   │   │   ├── sync.ts
│   │   │   │   ├── export.ts
│   │   │   │   ├── import.ts
│   │   │   │   ├── configure.ts
│   │   │   │   ├── login.ts
│   │   │   │   ├── logout.ts
│   │   │   │   ├── whoami.ts
│   │   │   │   ├── stats.ts
│   │   │   │   ├── backup.ts
│   │   │   │   ├── restore.ts
│   │   │   │   ├── config.ts
│   │   │   │   └── agent/
│   │   │   │       ├── status.ts
│   │   │   │       ├── ask.ts
│   │   │   │       └── suggest.ts
│   │   │   ├── components/         # Ink.js UI components
│   │   │   │   ├── TaskTable.tsx
│   │   │   │   ├── TaskCompact.tsx
│   │   │   │   ├── Spinner.tsx
│   │   │   │   ├── StarBurst.tsx
│   │   │   │   └── AsciiHeader.tsx
│   │   │   ├── lib/
│   │   │   │   ├── crypto.ts       # Node crypto wrapper
│   │   │   │   ├── auth.ts         # Credential storage + JWT management
│   │   │   │   ├── cache.ts        # SQLite local cache
│   │   │   │   ├── drive.ts        # Google Drive client
│   │   │   │   ├── sync.ts         # Sync engine
│   │   │   │   └── api.ts          # HTTP client for TaskAir API
│   │   │   └── index.ts            # CLI entry point (bin)
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── web/                        # Astro.js dashboard
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── TaskBoard.tsx       # React island: Kanban
│   │   │   │   ├── TaskCard.tsx        # React island: single card
│   │   │   │   ├── TaskModal.tsx       # React island: create/edit modal
│   │   │   │   ├── SyncStatus.tsx      # React island: WebSocket status
│   │   │   │   ├── SpaceBackground.tsx # React island: canvas starfield
│   │   │   │   └── EncryptionBadge.astro
│   │   │   ├── layouts/
│   │   │   │   ├── Base.astro
│   │   │   │   └── Dashboard.astro
│   │   │   ├── pages/
│   │   │   │   ├── index.astro         # Landing page
│   │   │   │   ├── login.astro
│   │   │   │   ├── register.astro
│   │   │   │   ├── dashboard/
│   │   │   │   │   ├── index.astro     # Task board
│   │   │   │   │   └── stats.astro     # Analytics
│   │   │   │   ├── settings/
│   │   │   │   │   └── index.astro
│   │   │   │   └── mcp/
│   │   │   │       └── index.astro
│   │   │   ├── lib/
│   │   │   │   ├── crypto.ts           # Web Crypto API wrapper
│   │   │   │   ├── api.ts              # Fetch client
│   │   │   │   └── websocket.ts        # WebSocket manager
│   │   │   └── styles/
│   │   │       └── global.css          # CSS variables + Tailwind base
│   │   ├── astro.config.mjs
│   │   └── package.json
│   │
│   └── mcp-server/                 # MCP server for AI agents
│       ├── src/
│       │   ├── tools/
│       │   │   ├── listTasks.ts
│       │   │   ├── addTask.ts
│       │   │   ├── completeTask.ts
│       │   │   ├── getTaskStats.ts
│       │   │   └── suggestPriorities.ts
│       │   ├── server.ts           # MCP server bootstrap
│       │   └── auth.ts             # Token validation middleware
│       └── package.json
│
├── packages/
│   ├── shared/                     # Shared types, utils (internal package)
│   │   ├── src/
│   │   │   ├── types.ts            # Task, User, Sync, EncryptedBlob types
│   │   │   ├── crypto.ts           # Shared crypto interface
│   │   │   └── constants.ts        # Shared enums, error codes
│   │   └── package.json
│   │
│   └── api/                        # Express backend
│       ├── src/
│       │   ├── routes/
│       │   │   ├── auth.ts         # /auth/*
│       │   │   ├── tasks.ts        # /tasks/*
│       │   │   ├── sync.ts         # /sync/*
│       │   │   └── mcp.ts          # /mcp/*
│       │   ├── middleware/
│       │   │   ├── auth.ts         # JWT verification
│       │   │   └── rateLimit.ts    # Express rate limiter
│       │   ├── services/
│       │   │   ├── googleDrive.ts
│       │   │   ├── supabase.ts
│       │   │   └── websocket.ts
│       │   └── index.ts
│       └── package.json
│
├── turbo.json
├── pnpm-workspace.yaml
└── package.json
```

---

## 4. Data Models

### 4.1 Shared TypeScript Types (`packages/shared/src/types.ts`)

```typescript
// ─── Task ───────────────────────────────────────────────────────────────────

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
  device_id: string;        // Device that last modified
  vector_clock: VectorClock;
}

export interface VectorClock {
  [deviceId: string]: number;
}

// ─── Encryption ─────────────────────────────────────────────────────────────

export interface EncryptedBlob {
  version: '1';
  salt: string;             // Base64 (16 bytes)
  iv: string;               // Base64 (16 bytes)
  ciphertext: string;       // Base64
  authTag: string;          // Base64 (16 bytes)
}

export interface TaskBundle {
  tasks: Task[];
  schema_version: '1';
  exported_at: string;      // ISO 8601
}

// ─── Sync ────────────────────────────────────────────────────────────────────

export interface SyncMetadata {
  user_id: string;
  device_id: string;
  file_id: string;          // Google Drive file ID
  checksum: string;         // SHA-256 of plaintext TaskBundle
  updated_at: string;
}

export interface SyncPayload {
  encrypted_blob: EncryptedBlob;
  checksum: string;
  last_modified: number;    // Unix timestamp (ms)
  device_id: string;
}

export interface ConflictResolution {
  strategy: 'last_write_wins' | 'merge';
  base_task: Task;
  incoming_task: Task;
  resolved_task: Task;
}

// ─── User ────────────────────────────────────────────────────────────────────

export interface UserProfile {
  id: string;               // Supabase auth UUID
  email: string;
  display_name?: string;
  created_at: string;
}

export interface DeviceRegistration {
  id: string;               // UUID
  user_id: string;
  device_name: string;
  platform: 'cli' | 'web' | 'mcp';
  last_sync_at?: string;
  sync_token: string;       // For WebSocket auth
}

// ─── API ─────────────────────────────────────────────────────────────────────

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;       // Unix timestamp
  user: UserProfile;
}
```

---

## 5. Database Schema (Supabase)

### 5.1 Schema

```sql
-- ─── Profiles ──────────────────────────────────────────────────────────────
-- Extends Supabase Auth (auth.users)
CREATE TABLE public.profiles (
  id              UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  display_name    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Devices ───────────────────────────────────────────────────────────────
CREATE TABLE public.devices (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_name     TEXT NOT NULL,
  platform        TEXT NOT NULL CHECK (platform IN ('cli', 'web', 'mcp')),
  sync_token      TEXT NOT NULL UNIQUE,  -- For WebSocket auth
  last_sync_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Sync Metadata ─────────────────────────────────────────────────────────
-- Stores non-sensitive metadata only; task content lives encrypted in Drive
CREATE TABLE public.sync_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id       UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  file_id         TEXT NOT NULL,    -- Google Drive file ID
  checksum        TEXT NOT NULL,    -- SHA-256 of plaintext TaskBundle (for integrity check)
  task_count      INTEGER,          -- Denormalized for stats (no task content)
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Unique constraint: one sync record per user (upsert pattern)
CREATE UNIQUE INDEX sync_logs_user_unique ON public.sync_logs (user_id);

-- ─── Indexes ───────────────────────────────────────────────────────────────
CREATE INDEX devices_user_id_idx ON public.devices (user_id);
CREATE INDEX sync_logs_user_id_idx ON public.sync_logs (user_id);
CREATE INDEX sync_logs_updated_at_idx ON public.sync_logs (updated_at DESC);

-- ─── Row Level Security ────────────────────────────────────────────────────
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: users can only read/write their own profile
CREATE POLICY "profiles_own" ON public.profiles
  USING (auth.uid() = id);

-- Devices: users can only see their own devices
CREATE POLICY "devices_own" ON public.devices
  USING (auth.uid() = user_id);

-- Sync logs: users can only see their own sync records
CREATE POLICY "sync_logs_own" ON public.sync_logs
  USING (auth.uid() = user_id);

-- ─── Triggers ──────────────────────────────────────────────────────────────
-- Auto-create profile on user registration
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id)
  VALUES (NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();
```

---

## 6. Encryption Architecture

### 6.1 Key Derivation Scheme

```
User Password (string)
      │
      ▼
PBKDF2 (SHA-256, 100,000 iterations, 32 bytes, random 16-byte salt)
      │
      ▼
Master Key (32 bytes)
      │
      ├──► HKDF (info: "taskair-encryption") → Encryption Key (32 bytes, AES-256)
      │
      └──► HKDF (info: "taskair-auth")       → Auth Key (32 bytes, for server MAC)
```

**Critical:** The Encryption Key never leaves the client. The Auth Key is used for server-side HMAC verification only and is never stored.

### 6.2 Encryption Function (Node.js)

```typescript
// packages/shared/src/crypto.ts
import {
  pbkdf2Sync,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
  hkdfSync
} from 'crypto';
import type { EncryptedBlob } from './types';

const PBKDF2_ITERATIONS = 100_000;
const KEY_LENGTH = 32; // 256 bits
const SALT_LENGTH = 16;
const IV_LENGTH = 16;

export class TaskAirCrypto {
  private deriveMasterKey(password: string, salt: Buffer): Buffer {
    return pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_LENGTH, 'sha256');
  }

  private deriveEncryptionKey(masterKey: Buffer): Buffer {
    return Buffer.from(
      hkdfSync('sha256', masterKey, '', 'taskair-encryption', KEY_LENGTH)
    );
  }

  encrypt(plaintext: string, password: string): EncryptedBlob {
    const salt = randomBytes(SALT_LENGTH);
    const iv = randomBytes(IV_LENGTH);
    const masterKey = this.deriveMasterKey(password, salt);
    const encKey = this.deriveEncryptionKey(masterKey);

    const cipher = createCipheriv('aes-256-gcm', encKey, iv);
    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final()
    ]);
    const authTag = cipher.getAuthTag(); // 16 bytes

    return {
      version: '1',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      ciphertext: encrypted.toString('base64'),
      authTag: authTag.toString('base64')
    };
  }

  decrypt(blob: EncryptedBlob, password: string): string {
    const salt = Buffer.from(blob.salt, 'base64');
    const iv = Buffer.from(blob.iv, 'base64');
    const ciphertext = Buffer.from(blob.ciphertext, 'base64');
    const authTag = Buffer.from(blob.authTag, 'base64');

    const masterKey = this.deriveMasterKey(password, salt);
    const encKey = this.deriveEncryptionKey(masterKey);

    const decipher = createDecipheriv('aes-256-gcm', encKey, iv);
    decipher.setAuthTag(authTag);

    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]).toString('utf8');
  }

  checksum(plaintext: string): string {
    return createHash('sha256').update(plaintext).digest('hex');
  }
}
```

### 6.3 Browser Equivalent (Web Crypto API)

```typescript
// apps/web/src/lib/crypto.ts
const PBKDF2_ITERATIONS = 100_000;

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encrypt(plaintext: string, password: string): Promise<EncryptedBlob> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt);
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  // AES-GCM in WebCrypto appends the 16-byte auth tag to the ciphertext
  const cipherWithTag = new Uint8Array(encrypted);
  const ciphertext = cipherWithTag.slice(0, -16);
  const authTag = cipherWithTag.slice(-16);

  return {
    version: '1',
    salt: btoa(String.fromCharCode(...salt)),
    iv: btoa(String.fromCharCode(...iv)),
    ciphertext: btoa(String.fromCharCode(...ciphertext)),
    authTag: btoa(String.fromCharCode(...authTag))
  };
}
```

> **Compatibility Note:** Both implementations produce identical `EncryptedBlob` JSON structure and are interoperable. The Node.js implementation uses `authTag` as a separate GCM field; the WebCrypto implementation manually splits it from the combined output.

---

## 7. Authentication System

### 7.1 CLI Auth Flow

```
1. `taskair configure`
   → Prompts for email, password, API URL
   → Writes to ~/.taskair/credentials (INI format, chmod 600)
   → Writes to ~/.taskair/config (user preferences)

2. `taskair login`
   → Reads ~/.taskair/credentials
   → POST /auth/login { email, password }
   → API validates via Supabase Auth
   → Returns { access_token, refresh_token, expires_at }
   → Stores tokens in OS keychain (keytar) + ~/.taskair/credentials
   → Registers device via POST /auth/device

3. Subsequent commands
   → Read token from OS keychain
   → If expired: POST /auth/refresh { refresh_token }
   → Attach as Authorization: Bearer <token> header

4. `taskair logout`
   → POST /auth/logout (revoke token server-side)
   → Delete from OS keychain
   → Remove tokens from ~/.taskair/credentials
```

### 7.2 Web Auth Flow

```
1. Register: POST /auth/register { email, password }
   → Supabase Auth creates user
   → Profile row auto-created via trigger

2. Login: POST /auth/login
   → Supabase Auth verifies
   → Returns access_token + refresh_token
   → Set as httpOnly cookies (SameSite=Lax, Secure)

3. Session refresh
   → Middleware checks access_token expiry on each request
   → Silent refresh via /auth/refresh if < 5 min remaining
   → On refresh failure: redirect to /login

4. Logout: POST /auth/logout
   → Supabase revokes session
   → Clear cookies
```

### 7.3 MCP Agent Auth

```
1. User generates MCP auth token via CLI:
   $ taskair mcp token
   → POST /mcp/token (requires user JWT)
   → Returns long-lived MCP token (30-day expiry)
   → User pastes into MCP client config

2. MCP server validates on each tool call:
   → Check Authorization: Bearer <mcp_token> header
   → Verify against Supabase sync_token in devices table
   → Scope: read + write tasks only (no auth changes)
```

### 7.4 JWT Structure

```json
{
  "sub": "<supabase-user-uuid>",
  "email": "user@example.com",
  "device_id": "<device-uuid>",
  "iat": 1718532000,
  "exp": 1718618400,
  "iss": "taskair-api",
  "type": "access | mcp"
}
```

---

## 8. API Specification

**Base URL:** `https://api.taskair.dev/v1`  
**Auth:** `Authorization: Bearer <jwt>` (all endpoints except `/auth/login`, `/auth/register`)

### 8.1 Auth Routes (`/auth`)

| Method | Path | Body | Response | Description |
|---|---|---|---|---|
| POST | `/auth/register` | `{ email, password }` | `AuthTokenResponse` | Register new user |
| POST | `/auth/login` | `{ email, password }` | `AuthTokenResponse` | Login, receive tokens |
| POST | `/auth/refresh` | `{ refresh_token }` | `AuthTokenResponse` | Refresh access token |
| POST | `/auth/logout` | — | `{ success }` | Revoke session |
| GET | `/auth/me` | — | `UserProfile` | Get current user |
| POST | `/auth/device` | `{ device_name, platform }` | `DeviceRegistration` | Register a device |

### 8.2 Sync Routes (`/sync`)

These routes handle the encrypted blob — the API never decrypts it.

| Method | Path | Body | Response | Description |
|---|---|---|---|---|
| GET | `/sync/status` | — | `SyncMetadata` | Get current sync state for user |
| POST | `/sync/upload` | `{ encrypted_blob, checksum, device_id }` | `SyncMetadata` | Upload encrypted task bundle |
| GET | `/sync/download` | — | `{ encrypted_blob, checksum, updated_at }` | Download latest encrypted bundle |
| GET | `/sync/versions` | — | `SyncVersion[]` | List available versions (for restore) |

### 8.3 MCP Routes (`/mcp`)

| Method | Path | Body | Response | Description |
|---|---|---|---|---|
| POST | `/mcp/token` | — | `{ token, expires_at }` | Issue MCP auth token |
| DELETE | `/mcp/token` | `{ token }` | `{ success }` | Revoke MCP token |
| GET | `/mcp/activity` | — | `McpActivityLog[]` | List recent MCP tool calls (for audit) |

### 8.4 Error Response Format

```json
{
  "success": false,
  "error": {
    "code": "AUTH_TOKEN_EXPIRED",
    "message": "Access token has expired. Please refresh."
  }
}
```

**Standard Error Codes:**

| Code | HTTP Status | Description |
|---|---|---|
| `AUTH_INVALID_CREDENTIALS` | 401 | Wrong email or password |
| `AUTH_TOKEN_EXPIRED` | 401 | JWT has expired |
| `AUTH_TOKEN_INVALID` | 401 | JWT signature invalid |
| `AUTH_FORBIDDEN` | 403 | Insufficient permissions |
| `SYNC_CHECKSUM_MISMATCH` | 409 | Uploaded blob checksum doesn't match declared |
| `SYNC_CONFLICT` | 409 | Version conflict detected |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

---

## 9. CLI Architecture

### 9.1 Entry Point & Command Registration

```typescript
// apps/cli/src/index.ts
#!/usr/bin/env node
import { program } from 'commander';
import { addCommand } from './commands/add';
// ... imports

program
  .name('taskair')
  .description('Space-themed task management with E2E encryption')
  .version('1.0.0');

// Register all commands
addCommand(program);
listCommand(program);
// ...

program.parseAsync(process.argv);
```

### 9.2 Local Cache (SQLite)

The CLI maintains a local SQLite database for offline support and fast reads.

**Schema:**
```sql
-- ~/.taskair/cache.db
CREATE TABLE tasks (
  id          TEXT PRIMARY KEY,
  data        TEXT NOT NULL,    -- JSON serialized Task (plaintext, local only)
  updated_at  TEXT NOT NULL,
  synced      INTEGER DEFAULT 0 -- 0 = dirty, 1 = synced
);

CREATE TABLE sync_queue (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4)))),
  operation   TEXT NOT NULL,    -- 'add' | 'update' | 'delete'
  task_id     TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
```

> **Security Note:** The local cache stores plaintext tasks. The cache file is located at `~/.taskair/cache.db` and should be chmod 600. It is never synced to the cloud. This is an intentional UX trade-off: the encryption overhead is only incurred on network operations.

### 9.3 Command Implementation Pattern

```typescript
// apps/cli/src/commands/add.ts
import { Command } from 'commander';
import { render } from 'ink';
import { TaskAirCrypto } from '@taskair/shared/crypto';
import { getAuth } from '../lib/auth';
import { LocalCache } from '../lib/cache';
import { SyncEngine } from '../lib/sync';
import { StarBurst } from '../components/StarBurst';

export function addCommand(program: Command) {
  program
    .command('add [description]')
    .alias('-a')
    .option('--priority <level>', 'Task priority', 'medium')
    .option('--due <datetime>', 'Due date (ISO 8601 or natural language)')
    .option('--tags <tags>', 'Comma-separated tags')
    .action(async (description, options) => {
      const auth = await getAuth(); // Throws if not logged in
      const cache = new LocalCache();

      const task: Task = {
        id: crypto.randomUUID(),
        description: description ?? await promptDescription(),
        priority: options.priority,
        due_date: options.due ? parseDate(options.due) : undefined,
        tags: options.tags ? options.tags.split(',') : [],
        status: 'pending',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        device_id: auth.deviceId,
        vector_clock: { [auth.deviceId]: 1 }
      };

      cache.insertTask(task);           // Fast local write
      render(<StarBurst label="Task added!" />);

      // Background sync (non-blocking)
      SyncEngine.queueSync(auth);
    });
}
```

---

## 10. Web Dashboard Architecture

### 10.1 Astro.js Islands Strategy

Astro renders pages as static HTML by default. React components are selectively hydrated as "islands" where interactivity is needed.

| Component | Hydration Strategy | Reason |
|---|---|---|
| `SpaceBackground` | `client:only="react"` | Canvas animation; no SSR value |
| `TaskBoard` | `client:load` | Core interactive element; hydrate immediately |
| `SyncStatus` | `client:load` | WebSocket needs to connect immediately |
| `TaskModal` | `client:idle` | Deferred until browser is idle |
| `EncryptionBadge` | None (Astro) | Static display; no JS needed |

### 10.2 WebSocket Client

```typescript
// apps/web/src/lib/websocket.ts
export class SyncWebSocket {
  private ws: WebSocket | null = null;
  private reconnectDelay = 1000;
  private maxReconnectDelay = 30_000;

  connect(syncToken: string, onUpdate: (payload: SyncPayload) => void) {
    this.ws = new WebSocket(`wss://api.taskair.dev/ws?token=${syncToken}`);

    this.ws.onmessage = (event) => {
      const payload = JSON.parse(event.data) as SyncPayload;
      onUpdate(payload);
    };

    this.ws.onclose = () => {
      // Exponential backoff reconnect
      setTimeout(() => {
        this.reconnectDelay = Math.min(
          this.reconnectDelay * 2,
          this.maxReconnectDelay
        );
        this.connect(syncToken, onUpdate);
      }, this.reconnectDelay);
    };

    this.ws.onopen = () => {
      this.reconnectDelay = 1000; // Reset on success
    };
  }

  disconnect() {
    this.ws?.close();
  }
}
```

### 10.3 Drag-and-Drop (Kanban)

Use `@dnd-kit/core` for accessible, performant drag-and-drop. On drop, optimistically update local state then trigger encrypted sync.

```typescript
// Kanban status column mapping
const COLUMNS: Record<TaskStatus, string> = {
  pending: 'To Do',
  in_progress: 'In Progress',
  completed: 'Done'
};
```

---

## 11. MCP Server Architecture

### 11.1 Server Bootstrap

```typescript
// apps/mcp-server/src/server.ts
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { listTasksTool } from './tools/listTasks';
import { addTaskTool } from './tools/addTask';
import { completeTaskTool } from './tools/completeTask';
import { getTaskStatsTool } from './tools/getTaskStats';
import { suggestPrioritiesTool } from './tools/suggestPriorities';

const server = new McpServer({
  name: 'taskair',
  version: '1.0.0'
});

// Register all tools
[listTasksTool, addTaskTool, completeTaskTool, getTaskStatsTool, suggestPrioritiesTool]
  .forEach(tool => server.tool(tool.name, tool.description, tool.inputSchema, tool.handler));

// Determine transport from env
const transport = process.env.MCP_TRANSPORT === 'sse'
  ? new SSEServerTransport('/sse', httpResponse)
  : new StdioServerTransport();

await server.connect(transport);
```

### 11.2 Tool Definitions

```typescript
// Tool: list_tasks
{
  name: 'list_tasks',
  description: 'List user tasks with optional filters. Returns decrypted task data.',
  inputSchema: {
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['pending', 'in_progress', 'completed', 'all'], default: 'all' },
      priority: { type: 'string', enum: ['high', 'medium', 'low', 'all'], default: 'all' },
      date_range: {
        type: 'object',
        properties: {
          from: { type: 'string', description: 'ISO 8601 datetime' },
          to: { type: 'string', description: 'ISO 8601 datetime' }
        }
      }
    }
  }
}

// Tool: add_task
{
  name: 'add_task',
  description: 'Create a new task for the authenticated user.',
  inputSchema: {
    type: 'object',
    required: ['description'],
    properties: {
      description: { type: 'string', minLength: 1, maxLength: 500 },
      priority: { type: 'string', enum: ['high', 'medium', 'low'], default: 'medium' },
      due_date: { type: 'string', description: 'ISO 8601 datetime' },
      tags: { type: 'array', items: { type: 'string' } }
    }
  }
}

// Tool: complete_task
{
  name: 'complete_task',
  description: 'Mark a task as completed.',
  inputSchema: {
    type: 'object',
    required: ['task_id'],
    properties: {
      task_id: { type: 'string', format: 'uuid' },
      note: { type: 'string', description: 'Optional completion note' }
    }
  }
}

// Tool: get_task_stats
{
  name: 'get_task_stats',
  description: 'Get aggregated task analytics for a given time period.',
  inputSchema: {
    type: 'object',
    properties: {
      period: { type: 'string', enum: ['day', 'week', 'month'], default: 'week' }
    }
  }
}

// Tool: suggest_priorities
{
  name: 'suggest_priorities',
  description: 'AI-powered analysis of which tasks to work on next, ranked by urgency.',
  inputSchema: {
    type: 'object',
    properties: {
      context: { type: 'string', description: 'Optional user context (e.g. current time, focus area)' },
      limit: { type: 'number', default: 5 }
    }
  }
}
```

---

## 12. Sync Engine

### 12.1 Sync Lifecycle

```
Local change (add/edit/delete)
    │
    ▼
Write to local SQLite cache (fast, sync=0)
    │
    ▼
Debounce 500ms
    │
    ▼
Acquire sync lock (prevent concurrent syncs)
    │
    ▼
Read all tasks from local cache
    │
    ▼
Serialize → JSON (TaskBundle)
    │
    ▼
Encrypt (AES-256-GCM) → EncryptedBlob
    │
    ▼
Compute SHA-256 checksum of plaintext TaskBundle
    │
    ▼
POST /sync/upload { encrypted_blob, checksum, device_id }
    │
    ▼
Update Supabase sync_logs (file_id, checksum, updated_at)
    │
    ▼
Broadcast via WebSocket to other connected devices
    │
    ▼
Other devices receive notification → download blob → decrypt → merge
```

### 12.2 Conflict Resolution

```typescript
// packages/shared/src/sync.ts

function resolveConflict(local: Task, remote: Task): Task {
  // Compare vector clocks
  const localClock = local.vector_clock[local.device_id] ?? 0;
  const remoteClock = remote.vector_clock[remote.device_id] ?? 0;

  // Same description, different metadata: merge metadata
  if (local.description === remote.description) {
    return mergeTaskMetadata(local, remote);
  }

  // Different descriptions: last-write-wins, but preserve both with timestamps
  if (new Date(local.updated_at) > new Date(remote.updated_at)) {
    return {
      ...local,
      // Append conflict marker for user to review
      completion_note: remote.description !== local.description
        ? `[Conflict] Remote version at ${remote.updated_at}: "${remote.description}"`
        : local.completion_note
    };
  }
  return remote;
}

function mergeTaskMetadata(local: Task, remote: Task): Task {
  return {
    ...remote, // Take remote as base
    tags: [...new Set([...local.tags, ...remote.tags])], // Merge tags
    vector_clock: mergeVectorClocks(local.vector_clock, remote.vector_clock)
  };
}

function mergeVectorClocks(a: VectorClock, b: VectorClock): VectorClock {
  const result: VectorClock = { ...a };
  for (const [deviceId, clock] of Object.entries(b)) {
    result[deviceId] = Math.max(result[deviceId] ?? 0, clock);
  }
  return result;
}
```

---

## 13. Google Drive Integration

### 13.1 OAuth Scopes

```
https://www.googleapis.com/auth/drive.appdata
```

> Use the `appdata` scope (not `drive`) — restricts access to the app-specific hidden folder. Users cannot browse TaskAir files in Drive UI.

### 13.2 File Structure in Drive

```
AppData folder (hidden, TaskAir-owned)
└── taskair-{userId}-tasks.enc     # Current encrypted task bundle
└── taskair-{userId}-backup-{ts}.enc  # Named backups
```

### 13.3 Upload/Download

```typescript
// packages/api/src/services/googleDrive.ts
export class DriveService {
  async uploadTaskBundle(
    userId: string,
    encryptedBlob: EncryptedBlob,
    checksum: string
  ): Promise<string> { // Returns file_id
    const content = JSON.stringify(encryptedBlob);
    const fileMetadata = {
      name: `taskair-${userId}-tasks.enc`,
      parents: ['appDataFolder'],
      mimeType: 'application/octet-stream',
      appProperties: {
        taskair_version: '1',
        checksum                         // SHA-256 of plaintext for integrity
        // NOTE: Never store task metadata here
      }
    };

    // Check if file exists → update vs create
    const existing = await this.findTaskFile(userId);
    if (existing) {
      const res = await this.drive.files.update({
        fileId: existing,
        requestBody: { appProperties: fileMetadata.appProperties },
        media: { body: content, mimeType: 'application/octet-stream' }
      });
      return res.data.id!;
    }

    const res = await this.drive.files.create({
      requestBody: fileMetadata,
      media: { body: content, mimeType: 'application/octet-stream' }
    });
    return res.data.id!;
  }

  async downloadTaskBundle(fileId: string): Promise<EncryptedBlob> {
    const res = await this.drive.files.get(
      { fileId, alt: 'media' },
      { responseType: 'stream' }
    );
    const content = await streamToString(res.data);
    return JSON.parse(content) as EncryptedBlob;
  }
}
```

---

## 14. Real-Time Infrastructure (WebSocket)

### 14.1 Server-Side WebSocket

```typescript
// packages/api/src/services/websocket.ts
import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage } from 'http';
import { verifyToken } from '../middleware/auth';

// Connection registry: userId → Set<WebSocket>
const connections = new Map<string, Set<WebSocket>>();

export function initWebSocketServer(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws: WebSocket, req: IncomingMessage) => {
    const token = new URL(req.url!, 'ws://base').searchParams.get('token');
    if (!token) return ws.close(4001, 'Missing token');

    const { userId, deviceId } = await verifyToken(token);
    if (!userId) return ws.close(4003, 'Invalid token');

    // Register connection
    if (!connections.has(userId)) connections.set(userId, new Set());
    connections.get(userId)!.add(ws);

    ws.on('close', () => {
      connections.get(userId)?.delete(ws);
    });

    // Ping/pong for keepalive
    ws.on('pong', () => { (ws as any).isAlive = true; });
  });

  // Heartbeat: close stale connections every 30s
  setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!(ws as any).isAlive) return ws.terminate();
      (ws as any).isAlive = false;
      ws.ping();
    });
  }, 30_000);
}

export function broadcastToUser(userId: string, payload: SyncPayload) {
  connections.get(userId)?.forEach((ws) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  });
}
```

---

## 15. Deployment Architecture

| Service | Platform | Config |
|---|---|---|
| **Web Dashboard** | Vercel | Astro static export; serverless functions for API proxy |
| **API Backend** | Railway | Node.js; WebSocket enabled; auto-deploy from `main` |
| **Supabase** | Supabase Cloud | Managed PostgreSQL + Auth; project in `us-east-1` |
| **MCP Server** | Docker / self-hosted | Users run locally or as a remote container |
| **CLI** | npm registry | `npm install -g taskair`; auto-update via `npm-check-updates` |

### 15.1 Environment Separation

| Env | API URL | Supabase Project |
|---|---|---|
| Development | `http://localhost:3001` | `taskair-dev` |
| Staging | `https://api-staging.taskair.dev` | `taskair-staging` |
| Production | `https://api.taskair.dev` | `taskair-prod` |

### 15.2 Vercel Configuration (`vercel.json`)

```json
{
  "framework": "astro",
  "buildCommand": "pnpm --filter web build",
  "outputDirectory": "apps/web/dist",
  "functions": {
    "api/**/*.ts": { "runtime": "nodejs20.x" }
  },
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Strict-Transport-Security", "value": "max-age=63072000" }
      ]
    }
  ]
}
```

---

## 16. Testing Strategy

### 16.1 Test Pyramid

```
          ┌────────────────┐
          │   E2E Tests    │  ~20 tests (Playwright)
          │  (web flows)   │
          └───────┬────────┘
        ┌─────────┴──────────┐
        │  Integration Tests  │  ~50 tests (Vitest + supertest)
        │  (API routes, sync) │
        └──────────┬──────────┘
   ┌───────────────┴────────────────┐
   │         Unit Tests              │  ~200 tests (Vitest)
   │  (crypto, models, CLI commands) │
   └─────────────────────────────────┘
```

### 16.2 Critical Test Cases

**Crypto (must achieve 100% coverage):**
- Encrypt → decrypt round trip produces identical plaintext
- Decryption with wrong password throws `AuthTagMismatch`
- Each encrypt call produces a different ciphertext (IV uniqueness)
- Node.js and Web Crypto implementations produce mutually decryptable blobs
- PBKDF2 iteration count is enforced (not configurable downward)

**Sync:**
- Conflict resolution: last-write-wins with vector clock merge
- Offline queue: changes made offline are applied on reconnect
- Checksum mismatch on upload is rejected with `SYNC_CHECKSUM_MISMATCH`

**Auth:**
- Expired JWT returns 401 with `AUTH_TOKEN_EXPIRED`
- Refresh token rotation invalidates old refresh token
- CLI credentials file is created with mode 0o600

### 16.3 Test Configuration

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['packages/shared/src/crypto.ts'],
      thresholds: { lines: 100, functions: 100 } // Crypto must be 100%
    }
  }
});
```

---

## 17. Observability & Logging

### 17.1 Logging Rules

- **Never log:** task content, plaintext, passwords, encryption keys, full JWTs
- **Always log:** request ID, user_id (not email), device_id, status code, latency
- **Log level:** `info` for all API requests; `error` for exceptions; `debug` in dev only

### 17.2 Log Format (JSON)

```json
{
  "timestamp": "2026-06-16T10:31:00.000Z",
  "level": "info",
  "request_id": "req_abc123",
  "user_id": "uuid-here",
  "device_id": "uuid-here",
  "method": "POST",
  "path": "/sync/upload",
  "status": 200,
  "latency_ms": 142
}
```

### 17.3 Health Check Endpoint

```
GET /health
→ 200 { status: "ok", version: "1.0.0", db: "connected", timestamp: "..." }
```

---

## 18. Security Requirements

| Requirement | Implementation |
|---|---|
| HTTPS only | HSTS header; HTTP → HTTPS redirect at load balancer |
| JWT signing | RS256; private key stored in Railway secrets |
| Credentials file permissions | `fs.chmodSync('~/.taskair/credentials', 0o600)` after write |
| Google Drive OAuth | Scope limited to `drive.appdata` |
| Rate limiting | `express-rate-limit`: 10 req/min on `/auth/*`; 60 req/min on `/sync/*` |
| CORS | Allowlist: `https://taskair.dev`, `https://*.taskair.dev` |
| Dependency audit | `pnpm audit` in CI; block on high severity |
| Secrets management | Railway encrypted env vars; never in `.env` committed to repo |
| XSS prevention | Astro auto-escapes; Content-Security-Policy header |
| SQL injection | Supabase client uses parameterized queries; no raw SQL with user input |

---

## 19. Environment Variables Reference

### API Backend

| Variable | Description | Example |
|---|---|---|
| `PORT` | Server port | `3001` |
| `SUPABASE_URL` | Supabase project URL | `https://xxx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (never expose to client) | `eyJ...` |
| `JWT_PRIVATE_KEY` | RS256 private key for JWT signing | `-----BEGIN RSA...` |
| `JWT_PUBLIC_KEY` | RS256 public key for JWT verification | `-----BEGIN PUBLIC...` |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID | `xxx.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret | `GOCSPX-...` |
| `GOOGLE_REDIRECT_URI` | OAuth callback URL | `https://api.taskair.dev/auth/google/callback` |
| `CORS_ORIGINS` | Allowed CORS origins | `https://taskair.dev` |
| `NODE_ENV` | Environment | `production` |

### Web Dashboard

| Variable | Description |
|---|---|
| `PUBLIC_API_URL` | TaskAir API base URL |
| `PUBLIC_SUPABASE_URL` | Supabase URL (public) |
| `PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (public) |
| `PUBLIC_WS_URL` | WebSocket URL |

### CLI (local config, not env vars)

Stored in `~/.taskair/credentials`:
```ini
[default]
api_url = https://api.taskair.dev
email = user@example.com
access_token = <jwt>
refresh_token = <token>
expires_at = 1718618400
device_id = <uuid>
```

---

## 20. Dependency Decisions (ADRs)

### ADR-001: Turborepo over Nx

**Decision:** Use Turborepo for monorepo orchestration.  
**Rationale:** Simpler configuration; better pnpm integration; sufficient for this scale. Nx adds complexity (plugins, generators) not needed in v1.

### ADR-002: Supabase Auth over custom JWT-only

**Decision:** Use Supabase Auth as the identity provider.  
**Rationale:** Handles email verification, password reset, and session management out of the box. Custom JWT layer sits on top for CLI token format compatibility.

### ADR-003: Google Drive over S3 for task storage

**Decision:** Store encrypted blobs in user's Google Drive (`appdata` folder).  
**Rationale:** Users own their data — no TaskAir storage costs; versioning is free; auditable. Trade-off: requires Google OAuth setup, which adds onboarding friction.

### ADR-004: better-sqlite3 over IndexedDB for CLI cache

**Decision:** Use `better-sqlite3` for local task cache in the CLI.  
**Rationale:** Synchronous API fits Commander.js command pattern; widely used; zero-config. IndexedDB is browser-only; LevelDB adds more complexity.

### ADR-005: Vitest over Jest

**Decision:** Use Vitest for all unit and integration tests.  
**Rationale:** Native ESM support; faster than Jest; same API. Jest's CommonJS default is incompatible with the ESM-first package setup.

### ADR-006: Web Crypto API over crypto-js in browser

**Decision:** Use native Web Crypto API in the web dashboard; no crypto-js.  
**Rationale:** Hardware-accelerated; no third-party dependency risk; available in all modern browsers. Ensures the encryption library itself cannot be tampered with via a supply chain attack.

---

*End of TRD v1.0*
