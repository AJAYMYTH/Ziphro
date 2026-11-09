# TaskAir — Zero-Knowledge API Documentation

| Attribute | Specification |
| :--- | :--- |
| **API version** | `v2` (Zero-Knowledge Hardened Contract) |
| **Date** | 8 November 2026 |
| **Runtime** | Astro 6 Server Endpoints (`output: 'server'`) on Vercel Serverless + Supabase PostgreSQL + Upstash Redis ([Repository](https://github.com/AJAYMYTH/TaskAir)) |
| **Clients** | Web Dashboard ([src/components/DashboardApp.tsx](https://github.com/AJAYMYTH/TaskAir/blob/main/src/components/DashboardApp.tsx)), Terminal CLI (`taskair-cli` in [cli/](https://github.com/AJAYMYTH/TaskAir/tree/main/cli)), AI Agent Server (`taskair-mcp` in [mcp-server/](https://github.com/AJAYMYTH/TaskAir/tree/main/mcp-server)) |
| **Contract rule** | This file is the strict cryptographic and HTTP contract between the Web, CLI, and MCP clients and the backend. Change it **in the same PR** as any route, schema, or crypto.ts change. |

## 1. Basics

| Item | Value |
| :--- | :--- |
| **Production Base URL** | `https://taskair.vercel.app` (configured via [cli/src/lib/api.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/cli/src/lib/api.ts) and [vercel.json](https://github.com/AJAYMYTH/TaskAir/blob/main/vercel.json)) |
| **Local Base URL** | `http://localhost:4321` (`npm run dev` via [package.json](https://github.com/AJAYMYTH/TaskAir/blob/main/package.json)) |
| **Format** | JSON, UTF-8, `Content-Type: application/json` |
| **Field naming** | `camelCase` in JSON payloads and envelope metadata; `snake_case` in PostgreSQL columns ([supabase/migrations/](https://github.com/AJAYMYTH/TaskAir/tree/main/supabase/migrations)) |
| **Ciphertext encoding** | Base64 (`iv`: 12 bytes / 16 chars, `salt`: 16 bytes / 24 chars, `authTag`: 16 bytes / 24 chars, `ciphertext`: max 5 MB) |
| **Hashes** | Lowercase hex SHA-256 (64 characters, `^[a-f0-9]{64}$`) for `payloadHash` and server-side token digests |
| **Dates** | ISO 8601 UTC (`2026-11-08T16:24:00Z`) |
| **IDs** | UUID v4 (`crypto.randomUUID()`) for `userId`, `taskId`, `deviceId`, and `Idempotency-Key` |

> **Zero-Knowledge Guarantee:** The TaskAir backend is an **untrusted encrypted-blob relay and revision coordinator**. Task titles, descriptions, tags, priorities, and statuses never cross the network in plaintext. Even under a full database and serverless memory compromise, an attacker obtains only opaque AES-256-GCM ciphertexts, SHA-256 token hashes ([20260710000000_hash_sync_tokens.sql](https://github.com/AJAYMYTH/TaskAir/blob/main/supabase/migrations/20260710000000_hash_sync_tokens.sql)), and HKDF-derived authentication verifiers.

### 1.1 Zero-Knowledge Key Hierarchy & Authentication

To prevent the server from ever seeing the user's raw passphrase during login or device registration (closing `SEC-01` in [src/pages/auth/login.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/auth/login.ts) and [src/pages/auth/device.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/auth/device.ts)), all clients execute a two-stage client-side key derivation before making any network call:

1. **Master Key Derivation (Client-Only):** Given the user's `passphrase` and normalized `email` (`email.trim().toLowerCase()`), the client derives a 256-bit `masterKey` using **PBKDF2-HMAC-SHA256** with **600,000 iterations** ([mcp-server/src/crypto.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/mcp-server/src/crypto.ts)).
2. **HKDF Subkey Separation (Client-Only):** Using **HKDF-SHA256** over `masterKey`, the client derives two cryptographically independent 256-bit subkeys:
   - `authKey = HKDF-SHA256(masterKey, salt="", info="taskair-auth-v2", len=32)` — Base64-encoded and sent to `/auth/register`, `/auth/login`, and `/auth/device` in place of the raw password.
   - `encKey = HKDF-SHA256(masterKey, salt=blobSalt, info="taskair-encryption-v2", len=32)` — Retained strictly in client memory (non-extractable `CryptoKey` in Web Worker for [src/components/DashboardApp.tsx](https://github.com/AJAYMYTH/TaskAir/blob/main/src/components/DashboardApp.tsx), or in-process memory for CLI/MCP) to encrypt and decrypt task blobs.
3. **Dual-Mode Bearer Verification ([src/lib/auth.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/lib/auth.ts)):** Every protected endpoint requires `Authorization: Bearer <token>`. The backend supports two token classes:
   - **Web Session JWT (`🌐/👤 Web`):** Short-lived Supabase Auth access token (also bound to `HttpOnly; Secure; SameSite=Lax` cookie `sb-access-token`).
   - **Device Sync Token (`🖥 CLI / 🤖 MCP`):** High-entropy 256-bit token prefixed `ta_live_<64-hex>`. The server computes `SHA256(token)` and queries `sync_devices.sync_token_hash` where `token_expires_at > NOW()` ([20260710000000_hash_sync_tokens.sql](https://github.com/AJAYMYTH/TaskAir/blob/main/supabase/migrations/20260710000000_hash_sync_tokens.sql)).

### 1.2 Cryptographic Envelope & Associated Authenticated Data (AAD)

All encrypted task bundles uploaded to `POST /sync/upload` and returned by `GET /sync/download` follow the `v2` authenticated envelope ([src/lib/crypto.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/lib/crypto.ts), [mcp-server/src/crypto.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/mcp-server/src/crypto.ts)):

```json
{
  "version": "2",
  "kdf": "pbkdf2-sha256+hkdf-sha256",
  "iterations": 600000,
  "salt": "q9fL2mP8xK1vR4tW7yZ0aA==",
  "iv": "b8E1nM4pQ7sV9xZ2",
  "ciphertext": "8fK2...base64_encrypted_task_array...",
  "authTag": "d4F6gH8jK0lM2nP4qR6sT8=="
}
```

- **GCM AAD Binding:** During encryption and decryption, the client passes canonical UTF-8 JSON `{ "u": userId, "r": revision, "v": 2 }` as AES-GCM `additionalData` (AAD). This cryptographically binds every ciphertext to the owning user ID and monotonic revision counter, preventing cross-account blob swapping and server-side rollback attacks.
- **Legacy `v1` Compatibility:** Clients transparently decrypt legacy `v1` blobs (100,000-iteration PBKDF2 without HKDF or AAD) and re-encrypt them as `v2` on the next write ([mcp-server/src/crypto.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/mcp-server/src/crypto.ts)).

### 1.3 Response Envelope

Every API response uses a deterministic JSON envelope matching [src/lib/auth.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/lib/auth.ts) and includes an `X-Request-Id` header:

```json
// Success
{
  "success": true,
  "data": { ... },
  "meta": { "nextCursor": "eyJ...", "total": 42 }
}

// Failure
{
  "success": false,
  "error": {
    "code": "REVISION_CONFLICT",
    "message": "Server holds revision 14; client expected 13. Pull and merge vector clocks first.",
    "details": { "serverRevision": 14, "serverPayloadHash": "9f86d081..." },
    "requestId": "req_8d7f3a21c9e0"
  }
}
```

`meta` is included only on paginated list endpoints (`GET /auth/devices`, `GET /mcp/events`).

### 1.4 Pagination

List endpoints (`GET /auth/devices`, `GET /mcp/events`) accept `?limit=` (default `20`, max `50`) and `?cursor=` (opaque Base64 cursor from `meta.nextCursor`). Results are ordered newest-first (`created_at DESC, id DESC`).

### 1.5 Idempotency & Optimistic Concurrency

Endpoints marked **🔁** (`POST /sync/upload`, `POST /auth/device`, `POST /backup/drive`) require `Idempotency-Key: <uuid>`.
- The client generates one UUID v4 per sync/mutation intent, reuses it across network retries, and generates a fresh UUID for new mutations.
- Replayed requests within 24 hours return the cached result with HTTP `200` and header `X-Idempotent-Replay: true`.
- `POST /sync/upload` additionally enforces optimistic concurrency via `expectedRevision`: if `expectedRevision` does not match the database's current `revision` (and the `Idempotency-Key` is new), the server rejects the write with `409 REVISION_CONFLICT` so the client can run a deterministic vector-clock merge.

### 1.6 Rate Limits (Upstash Redis Sliding Window)

Configured in [src/lib/rateLimit.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/lib/rateLimit.ts) using `@upstash/ratelimit` sliding windows with an in-memory LRU fallback if Redis is unreachable. Client IP is extracted strictly from the first hop of `x-vercel-forwarded-for`.

| Route Group | Identifier Key | Window Limit | Lockout / Exceed Behavior |
| :--- | :--- | :--- | :--- |
| `POST /auth/login`, `POST /auth/register`, `POST /auth/device` | Dual key: `ip:<clientIp>` AND `acct:<sha256(email)>` | 10 req / 60 s per IP; 5 failures / 60 s per account | `429 RATE_LIMITED` + `Retry-After` header |
| `POST /sync/upload`, `POST /backup/drive` | `user:<userId>` | 30 req / 60 s per user | `429 RATE_LIMITED` + `Retry-After` header |
| `GET /sync/download`, `GET /sync/status` | `user:<userId>` | 60 req / 60 s per user | `429 RATE_LIMITED` + `Retry-After` header |
| `GET /auth/me`, `GET /auth/devices`, `POST /mcp/events` | `user:<userId>` | 120 req / 60 s per user | `429 RATE_LIMITED` + `Retry-After` header |

### 1.7 CORS & Security Headers

Enforced via [vercel.json](https://github.com/AJAYMYTH/TaskAir/blob/main/vercel.json) and route middleware ([src/pages/sync/status.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/sync/status.ts)):
- **Allowed Origins:** Strictly allowlisted to `https://taskair.vercel.app` and `http://localhost:4321` (unknown `Origin` headers receive `403 ORIGIN_FORBIDDEN`, never a fallback origin).
- **Allowed Headers:** `Authorization, Content-Type, Idempotency-Key, X-Device-Id`.
- **Security Headers:** `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and strict nonce-based `Content-Security-Policy` (no `'unsafe-eval'`).

## 2. Error Codes

| HTTP | Code | Meaning |
| :--- | :--- | :--- |
| 400 | `BAD_REQUEST` | Malformed JSON body or missing required header (`Idempotency-Key`, `X-Device-Id`) |
| 401 | `UNAUTHENTICATED` | Missing, malformed, or expired Supabase JWT or `ta_live_` device sync token |
| 401 | `INVALID_AUTH_KEY` | HKDF-derived `authKey` verifier does not match the account record |
| 401 | `DEVICE_TOKEN_EXPIRED` | CLI/MCP `sync_token` has passed its 90-day `token_expires_at` TTL ([20260710000000_hash_sync_tokens.sql](https://github.com/AJAYMYTH/TaskAir/blob/main/supabase/migrations/20260710000000_hash_sync_tokens.sql)) |
| 403 | `FORBIDDEN` | Caller does not own the requested resource or Row-Level Security denied access |
| 403 | `ORIGIN_FORBIDDEN` | Request `Origin` is not in the strict CORS allowlist |
| 404 | `NOT_FOUND` | Requested vault blob, device registration, or backup snapshot does not exist |
| 409 | `ACCOUNT_EXISTS` | Registration attempted for an email that already has an active vault |
| 409 | `REVISION_CONFLICT` | `expectedRevision` < server `revision`; `details` includes `serverRevision` and `serverPayloadHash` |
| 409 | `HASH_MISMATCH` | Uploaded `payloadHash` does not match `SHA256(ciphertext)` computed by server |
| 409 | `DOWNGRADE_FORBIDDEN` | Attempted to upload a `v1` (100k PBKDF2) blob to a vault already upgraded to `v2` (600k PBKDF2 + HKDF) |
| 413 | `PAYLOAD_TOO_LARGE` | Encrypted ciphertext exceeds the 5 MB (`5,242,880` bytes) hard limit |
| 422 | `VALIDATION_FAILED` | Zod schema validation failed; field-level errors returned in `details.issues[]` |
| 429 | `RATE_LIMITED` | Sliding-window rate limit exceeded; inspect `Retry-After` seconds (see 1.6) |
| 502 | `STORAGE_PROVIDER_ERROR` | Upstream Supabase or Google Drive `appDataFolder` storage operation failed |
| 500 | `INTERNAL` | Unexpected server error; reference `error.requestId` in logs |

## 3. Endpoint Index

Legend — **Auth:** 🌐 public · 🔑 Web JWT (`sb-access-token` or Bearer JWT) · 🖥 Device Sync Token (`ta_live_...` used by CLI & MCP) · 👤 Either Web JWT or Device Sync Token ([src/lib/auth.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/lib/auth.ts)). **🔁** requires `Idempotency-Key: <uuid>`.

### 3.1 System & Health

| Method & Path | Auth | Source File | Purpose |
| :--- | :--- | :--- | :--- |
| `GET /api/health` | 🌐 | `src/pages/api/health.ts` | Returns `{ ok, version, cryptoMinVersion, time }` |

### 3.2 Zero-Knowledge Authentication & Device Provisioning

| Method & Path | Auth | Source File | Purpose |
| :--- | :--- | :--- | :--- |
| `POST /auth/register` | 🌐 | [src/pages/auth/register.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/auth/register.ts) | Create account using HKDF `authKey` + initialize empty `v2` encrypted vault |
| `POST /auth/login` | 🌐 | [src/pages/auth/login.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/auth/login.ts) | Verify `authKey`, issue Web JWT + `HttpOnly` session cookies |
| `POST /auth/logout` | 🔑 | [src/pages/auth/logout.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/auth/logout.ts) | Revoke Supabase session and clear `sb-access-token` / `sb-refresh-token` cookies |
| `GET /auth/me` | 👤 | [src/pages/auth/me.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/auth/me.ts) | Return authenticated user profile, active `authMode`, and vault metadata |
| `POST /auth/device` 🔁 | 🌐 | [src/pages/auth/device.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/auth/device.ts) | Authenticate CLI/MCP device via `authKey` and issue a 90-day `ta_live_` sync token (stored hashed) |
| `GET /auth/devices` | 🔑 | `src/pages/auth/devices.ts` | List active CLI/MCP devices (`deviceId`, `deviceName`, `lastSyncedAt`, `expiresAt`) |
| `DELETE /auth/devices/:deviceId` | 🔑 | `src/pages/auth/devices/[id].ts` | Immediately revoke a CLI or MCP device sync token |

### 3.3 Zero-Knowledge Vault Synchronization

| Method & Path | Auth | Source File | Purpose |
| :--- | :--- | :--- | :--- |
| `GET /sync/status` | 👤 | [src/pages/sync/status.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/sync/status.ts) | Lightweight poll returning current `revision`, `payloadHash`, `updatedAt`, and `vectorClockSummary` |
| `GET /sync/download` | 👤 | [src/pages/sync/download.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/sync/download.ts) | Download the latest `EncryptedBlob` (`v2`), `revision`, `payloadHash`, and `deviceId` |
| `POST /sync/upload` 🔁 | 👤 | [src/pages/sync/upload.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/sync/upload.ts) | Upload new `EncryptedBlob` with `expectedRevision` CAS check and `payloadHash` verification |

### 3.4 External Encrypted Backup & Audit Telemetry

| Method & Path | Auth | Source File | Purpose |
| :--- | :--- | :--- | :--- |
| `POST /backup/drive` 🔁 | 🔑 | [src/lib/drive.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/lib/drive.ts) | Push current `EncryptedBlob` to Google Drive `appDataFolder` via OAuth2 PKCE token |
| `POST /mcp/events` | 🖥 | [20260619000000_create_mcp_events.sql](https://github.com/AJAYMYTH/TaskAir/blob/main/supabase/migrations/20260619000000_create_mcp_events.sql) | Record privacy-preserving MCP tool invocation telemetry (tool name, duration, status — zero task content) |
| `GET /mcp/events` | 🔑 | [20260619000000_create_mcp_events.sql](https://github.com/AJAYMYTH/TaskAir/blob/main/supabase/migrations/20260619000000_create_mcp_events.sql) | List the user's own MCP tool audit events (enforced via PostgreSQL RLS `auth.uid() = user_id`) |

### 3.5 Local MCP Server Tool Contract (`stdio` JSON-RPC 2.0)

Exposed locally by [mcp-server/src/index.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/mcp-server/src/index.ts) over `StdioServerTransport` for Claude Desktop, Cursor, and Windsurf. Decryption occurs strictly inside the local MCP process using `TASKAIR_ENCRYPTION_PASSWORD`.

| MCP Tool Name | Transport | Mutates Vault | Purpose |
| :--- | :--- | :--- | :--- |
| `list_tasks` | `stdio` | No | Pulls encrypted blob via `GET /sync/download`, decrypts in local RAM, and filters by `status`, `priority`, or `tag` |
| `add_task` | `stdio` | Yes (🔁) | Pulls latest blob, appends new `Task`, increments local `vector_clock[deviceId]`, re-encrypts (`v2`), and calls `POST /sync/upload` |
| `complete_task` | `stdio` | Yes (🔁) | Marks matching task ID/prefix `completed`, increments `vector_clock`, re-encrypts, and uploads |
| `update_task` | `stdio` | Yes (🔁) | Updates task fields (`title`, `priority`, `dueDate`, `tags`), bumps `vector_clock`, re-encrypts, and uploads |
| `delete_task` | `stdio` | Yes (🔁) | Tombstones or removes task entry, increments `vector_clock`, re-encrypts, and uploads |
| `get_summary` | `stdio` | No | Computes aggregate counts (total, pending, completed, high-priority, overdue) in local memory |

## 4. Endpoint Details

### 4.1 `POST /auth/register`

Creates a new user account using the client-derived `authKey` (so the server never sees the raw passphrase) and seeds revision `1` of the user's encrypted vault.

Request
```json
{
  "email": "ajay@taskair.dev",
  "authKey": "7mK9pL2vR4tW8yZ0aB3cD5eF6gH8jK0lM2nP4qR6sT8=",
  "kdfParams": {
    "algorithm": "pbkdf2-sha256+hkdf-sha256",
    "iterations": 600000,
    "salt": "q9fL2mP8xK1vR4tW7yZ0aA=="
  },
  "initialBlob": {
    "version": "2",
    "iterations": 600000,
    "salt": "q9fL2mP8xK1vR4tW7yZ0aA==",
    "iv": "b8E1nM4pQ7sV9xZ2",
    "ciphertext": "4aT9xL2m...",
    "authTag": "d4F6gH8jK0lM2nP4qR6sT8=="
  },
  "payloadHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

Response `201`
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "8f14e45f-ceea-467f-a814-243494648912",
      "email": "ajay@taskair.dev",
      "createdAt": "2026-11-08T16:24:00Z"
    },
    "vault": {
      "revision": 1,
      "cryptoVersion": "2",
      "payloadHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    }
  }
}
```
Errors: `ACCOUNT_EXISTS`, `VALIDATION_FAILED`, `HASH_MISMATCH`, `RATE_LIMITED`.

### 4.2 `POST /auth/login`

Authenticates the Web Dashboard ([src/pages/auth/login.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/auth/login.ts)) using the HKDF-derived `authKey` and sets `HttpOnly; Secure; SameSite=Lax` cookies (`sb-access-token`, `sb-refresh-token`).

Request
```json
{
  "email": "ajay@taskair.dev",
  "authKey": "7mK9pL2vR4tW8yZ0aB3cD5eF6gH8jK0lM2nP4qR6sT8="
}
```

Response `200`
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "expiresIn": 3600,
    "user": {
      "id": "8f14e45f-ceea-467f-a814-243494648912",
      "email": "ajay@taskair.dev"
    },
    "kdfParams": {
      "algorithm": "pbkdf2-sha256+hkdf-sha256",
      "iterations": 600000,
      "salt": "q9fL2mP8xK1vR4tW7yZ0aA=="
    }
  }
}
```
Errors: `INVALID_AUTH_KEY` (returned identically for unknown email or wrong `authKey` to prevent account enumeration), `RATE_LIMITED`.

### 4.3 `POST /auth/device` 🔁

Provisions a dedicated device sync token for `taskair-cli` ([cli/src/lib/api.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/cli/src/lib/api.ts)) or `taskair-mcp` ([mcp-server/src/index.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/mcp-server/src/index.ts)). As implemented in [src/pages/auth/device.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/auth/device.ts) and [20260710000000_hash_sync_tokens.sql](https://github.com/AJAYMYTH/TaskAir/blob/main/supabase/migrations/20260710000000_hash_sync_tokens.sql), the raw `syncToken` is returned **once** to the caller while the database stores only `sync_token_hash = SHA256(syncToken)`.

Request
```json
{
  "email": "ajay@taskair.dev",
  "authKey": "7mK9pL2vR4tW8yZ0aB3cD5eF6gH8jK0lM2nP4qR6sT8=",
  "deviceId": "c39a4b10-91e2-4c60-8114-56789abcdef0",
  "deviceName": "Ajay-ThinkPad-Linux-CLI",
  "clientType": "cli"
}
```

Response `201`
```json
{
  "success": true,
  "data": {
    "deviceId": "c39a4b10-91e2-4c60-8114-56789abcdef0",
    "syncToken": "ta_live_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0e9f8a",
    "expiresAt": "2027-02-06T16:24:00Z",
    "kdfParams": {
      "algorithm": "pbkdf2-sha256+hkdf-sha256",
      "iterations": 600000,
      "salt": "q9fL2mP8xK1vR4tW7yZ0aA=="
    }
  }
}
```
Errors: `INVALID_AUTH_KEY`, `VALIDATION_FAILED`, `RATE_LIMITED`.

### 4.4 `GET /auth/me`

Verifies either a Web JWT or a `ta_live_` device token via `verifyRequest()` ([src/lib/auth.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/lib/auth.ts)).

Response `200`
```json
{
  "success": true,
  "data": {
    "userId": "8f14e45f-ceea-467f-a814-243494648912",
    "email": "ajay@taskair.dev",
    "authMode": "device_token",
    "deviceId": "c39a4b10-91e2-4c60-8114-56789abcdef0",
    "vaultRevision": 14
  }
}
```
Errors: `UNAUTHENTICATED`, `DEVICE_TOKEN_EXPIRED`.

### 4.5 `GET /sync/status`

Lightweight metadata check ([src/pages/sync/status.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/sync/status.ts)) used by Web, CLI, and MCP clients before pulling the full ciphertext blob.

Response `200`
```json
{
  "success": true,
  "data": {
    "hasRemoteBlob": true,
    "revision": 14,
    "cryptoVersion": "2",
    "payloadHash": "4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
    "lastUpdatedByDeviceId": "c39a4b10-91e2-4c60-8114-56789abcdef0",
    "updatedAt": "2026-11-08T16:20:11Z"
  }
}
```

### 4.6 `GET /sync/download`

Downloads the authenticated user's encrypted task bundle ([src/pages/sync/download.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/sync/download.ts)). The client must verify `SHA256(encryptedPayload.ciphertext) === payloadHash` and authenticate the AES-GCM tag with AAD `{ "u": userId, "r": revision, "v": 2 }` before parsing the decrypted JSON task array.

Response `200`
```json
{
  "success": true,
  "data": {
    "userId": "8f14e45f-ceea-467f-a814-243494648912",
    "revision": 14,
    "deviceId": "c39a4b10-91e2-4c60-8114-56789abcdef0",
    "payloadHash": "4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
    "updatedAt": "2026-11-08T16:20:11Z",
    "encryptedPayload": {
      "version": "2",
      "iterations": 600000,
      "salt": "q9fL2mP8xK1vR4tW7yZ0aA==",
      "iv": "b8E1nM4pQ7sV9xZ2",
      "ciphertext": "8fK2mN9pQ4rT7vW0yZ3bC6dF...",
      "authTag": "d4F6gH8jK0lM2nP4qR6sT8=="
    }
  }
}
```
Errors: `UNAUTHENTICATED`, `NOT_FOUND` (if vault has no uploaded blob yet).

### 4.7 `POST /sync/upload` 🔁

Atomically commits a new encrypted blob to the user's vault ([src/pages/sync/upload.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/sync/upload.ts)) using compare-and-swap on `expectedRevision`. Legacy alias maintained for backwards compatibility.

### 4.8 `/api/v1/tasks` (Production CRUD Task Synchronization Endpoint) 🔁

Unified production-grade REST endpoint ([src/pages/api/v1/tasks.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/pages/api/v1/tasks.ts)) for zero-knowledge encrypted task exchange across Web, CLI, and MCP. Follows the **URL Path Versioning** policy (`/v1/`) to prevent breaking changes across client applications.

- **`GET /api/v1/tasks`**: Retrieve the user's encrypted task vault and sync metadata. Supports query filters and `?revision=<num>` to efficiently check for unmutated revisions without transferring unchanged payloads.
- **`POST /api/v1/tasks` 🔁**: Push a new encrypted task bundle revision. Enforces monotonic revision progression and SHA-256 payload integrity.
- **`PUT /api/v1/tasks` 🔁**: Optimistic concurrency compare-and-swap update (`expected_revision`). Returns `409 REVISION_CONFLICT` with cloud vault state upon conflict for deterministic CRDT merge.
- **`PATCH /api/v1/tasks` 🔁**: Atomic mutations, task status transitions, and CRDT synchronizations with revision validation.
- **`DELETE /api/v1/tasks`**: Reset / clear user's encrypted task vault.
- **`OPTIONS /api/v1/tasks`**: Full CORS negotiation supporting Web, CLI, and MCP clients.

Headers: `Authorization: Bearer <token>`, `Idempotency-Key: <uuid>`

Request
```json
{
  "deviceId": "c39a4b10-91e2-4c60-8114-56789abcdef0",
  "expectedRevision": 14,
  "payloadHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "encryptedPayload": {
    "version": "2",
    "iterations": 600000,
    "salt": "q9fL2mP8xK1vR4tW7yZ0aA==",
    "iv": "x9A2cE5gH8jK1mN4",
    "ciphertext": "2dG5jM8pR1tV4wY7zB0cE3fH...",
    "authTag": "k7M9pR2tV5wY8zB1cE4fH7=="
  }
}
```

Server handling order:
1. Verify Bearer token (`verifyRequest`) and check sliding-window rate limit (`30 / min / user`).
2. Validate request body against `UploadPayloadSchema` (Zod: `version === '2'`, `iv` length 16 Base64 chars, `authTag` length 24 Base64 chars, `ciphertext` ≤ 5 MB).
3. Compute `SHA256(Buffer.from(encryptedPayload.ciphertext, 'base64'))` and verify it equals `payloadHash` in constant time (`HASH_MISMATCH` on failure).
4. Execute conditional SQL update: `UPDATE user_vaults SET encrypted_payload = $1, payload_hash = $2, revision = revision + 1, updated_at = NOW() WHERE user_id = $3 AND revision = $4 RETURNING revision, updated_at`.
5. If 0 rows updated, fetch current `revision` and `payload_hash` and return `409 REVISION_CONFLICT`.

Response `200`
```json
{
  "success": true,
  "data": {
    "revision": 15,
    "payloadHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "updatedAt": "2026-11-08T16:25:04Z"
  }
}
```
Failure `409 REVISION_CONFLICT`
```json
{
  "success": false,
  "error": {
    "code": "REVISION_CONFLICT",
    "message": "Vault is at revision 15; expected 14. Download remote blob and merge vector clocks.",
    "details": {
      "serverRevision": 15,
      "serverPayloadHash": "7c4a8d09ca3762af61e59520943dc26494f8941b000000000000000000000000"
    },
    "requestId": "req_3b9e1a44f2c1"
  }
}
```
Other failures: `HASH_MISMATCH`, `DOWNGRADE_FORBIDDEN`, `PAYLOAD_TOO_LARGE`, `VALIDATION_FAILED`, `RATE_LIMITED`.

### 4.8 Decrypted Plaintext Schema & Vector-Clock Merge Rules (Client-Side Contract)

Once decrypted in client memory, `ciphertext` resolves to a UTF-8 JSON payload matching [src/lib/types.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/src/lib/types.ts):

```json
{
  "schemaVersion": 2,
  "exportedAt": "2026-11-08T16:25:00Z",
  "tasks": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "title": "Harden TaskAir zero-knowledge auth routes",
      "description": "Replace plaintext password login with HKDF authKey verifier",
      "status": "in-progress",
      "priority": "high",
      "tags": ["security", "crypto"],
      "dueDate": "2026-11-15T18:00:00Z",
      "createdAt": "2026-11-08T10:00:00Z",
      "updatedAt": "2026-11-08T16:24:55Z",
      "deletedAt": null,
      "deviceId": "c39a4b10-91e2-4c60-8114-56789abcdef0",
      "vectorClock": {
        "c39a4b10-91e2-4c60-8114-56789abcdef0": 4,
        "web-99a8b7c6": 2
      }
    }
  ]
}
```

**Deterministic Conflict Resolution (when `POST /sync/upload` returns `409 REVISION_CONFLICT`):**
1. Client calls `GET /sync/download` and decrypts `remoteTasks` at `serverRevision`.
2. For each task `id` present in `localTasks ∪ remoteTasks`:
   - If `local.vectorClock` dominates `remote.vectorClock` ($\forall k: L[k] \ge R[k]$ and $\exists k: L[k] > R[k]$), keep `local`.
   - If `remote.vectorClock` dominates `local.vectorClock`, keep `remote`.
   - If concurrent (neither dominates), resolve deterministically via Last-Write-Wins on `updatedAt` (tie-breaking lexicographically on `deviceId`) and set `merged.vectorClock[k] = max(L[k], R[k])` for all $k$, then increment `merged.vectorClock[currentDeviceId]`.
3. Re-encrypt `mergedTasks` with AAD `{ "u": userId, "r": serverRevision + 1, "v": 2 }` and retry `POST /sync/upload` with `expectedRevision: serverRevision`.

### 4.9 `POST /mcp/events` and `GET /mcp/events`

Backed by `public.mcp_events` ([20260619000000_create_mcp_events.sql](https://github.com/AJAYMYTH/TaskAir/blob/main/supabase/migrations/20260619000000_create_mcp_events.sql)) with PostgreSQL Row-Level Security (`USING (auth.uid() = user_id)`). Records operational metrics from [mcp-server/src/index.ts](https://github.com/AJAYMYTH/TaskAir/blob/main/mcp-server/src/index.ts) without ever logging task titles or plaintext parameters.

Request `POST /mcp/events`
```json
{
  "deviceId": "c39a4b10-91e2-4c60-8114-56789abcdef0",
  "toolName": "complete_task",
  "status": "success",
  "durationMs": 184,
  "revisionAfter": 15
}
```

Response `201`
```json
{
  "success": true,
  "data": {
    "id": "b19f2e30-4a12-4901-9f22-1029384756ab",
    "recordedAt": "2026-11-08T16:25:05Z"
  }
}
```

## 5. Client Usage Example (Zero-Knowledge Sync Flow)

```ts
// Shared client flow across Web (src/lib/crypto.ts), CLI (cli/src/lib/api.ts), and MCP (mcp-server/src/crypto.ts)
const { authKey, encKey } = await deriveAccountKeys(passphrase, email, kdfParams.salt);

// 1. Download current encrypted vault
const remote = await api<DownloadResponse>('/sync/download', {
  headers: { Authorization: `Bearer ${syncToken}` },
});

// 2. Authenticate AES-GCM tag + AAD and decrypt strictly in local RAM
const tasks = decryptWithAAD(remote.data.encryptedPayload, encKey, {
  userId: remote.data.userId,
  revision: remote.data.revision,
});

// 3. Mutate local task + advance vector clock for this device
const updatedTasks = applyTaskMutation(tasks, deviceId, { type: 'complete', taskId });
const nextRevision = remote.data.revision + 1;
const { blob, payloadHash } = encryptWithAAD(JSON.stringify({ schemaVersion: 2, tasks: updatedTasks }), encKey, {
  userId: remote.data.userId,
  revision: nextRevision,
});

// 4. Upload with Idempotency-Key and Compare-And-Swap expectedRevision
await api<UploadResponse>('/sync/upload', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${syncToken}`,
    'Idempotency-Key': crypto.randomUUID(),
  },
  json: {
    deviceId,
    expectedRevision: remote.data.revision,
    payloadHash,
    encryptedPayload: blob,
  },
});
```

## 6. Changelog

| Date | Change |
| :--- | :--- |
| 2026-11-08 | Drafted `v2` Zero-Knowledge API Contract for [AJAYMYTH/TaskAir](https://github.com/AJAYMYTH/TaskAir), adding HKDF `authKey` separation, AES-GCM AAD revision binding, CAS `expectedRevision` conflict handling, and MCP `stdio` tool specifications |
| 2026-07-10 | Added SHA-256 device sync token hashing and 90-day TTL expiration ([20260710000000_hash_sync_tokens.sql](https://github.com/AJAYMYTH/TaskAir/blob/main/supabase/migrations/20260710000000_hash_sync_tokens.sql)) |
| 2026-06-19 | Added `mcp_events` table with PostgreSQL Row-Level Security ([20260619000000_create_mcp_events.sql](https://github.com/AJAYMYTH/TaskAir/blob/main/supabase/migrations/20260619000000_create_mcp_events.sql)) |
