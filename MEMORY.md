# Ziphro — Project Memory & Architecture Record

## Project Overview
Ziphro is an end-to-end encrypted (E2EE), zero-knowledge task management ecosystem comprising:
1. **Web Dashboard**: Astro 6.4.7 + React 19.2.7 serverless application hosted on Vercel.
2. **Terminal CLI (`ziphro-cli`)**: Interactive terminal application built with Ink and Commander.
3. **Model Context Protocol (`ziphro-mcp`)**: Native MCP server enabling AI agents (e.g., Claude, Antigravity) to query and mutate tasks over stdio without exposing plaintext to cloud APIs.
4. **Backend Infrastructure**: Supabase PostgreSQL with Row-Level Security (RLS) policies, Upstash Redis rate limiting, and pluggable cloud storage.

---

## Architectural & Security Blueprint (Post-Audit 2026)

### 1. Zero-Knowledge Cryptographic Boundary (`@ziphro/crypto`)
- **Key Hierarchy**: Master passphrase is never transmitted over the network or saved in server logs.
  - PBKDF2: 600,000 iterations with SHA-256 and normalized lowercase email salt generates a 32-byte `masterKey`.
  - Subkey 1 (`authSecret`): Derived via HKDF-SHA256 with info `'ziphro-auth-v2'`. Passed to `/auth/login`, `/auth/register`, and Supabase Auth as authentication password.
  - Subkey 2 (`encKey`): Derived via HKDF-SHA256 with info `'ziphro-encryption-v2'`. Retained strictly on the client for payload encryption.
- **Envelope & AAD Binding**:
  - AES-256-GCM with 12-byte IVs.
  - Additional Authenticated Data (AAD): `Buffer.from(JSON.stringify({ u: userId, r: revision, v: 2 }))`.
  - Prevents ciphertext tampering, cross-account blob swapping, and replay attacks.
- **Asynchronous Execution**:
  - Web: Native `crypto.subtle` (`PBKDF2`, `HKDF`, `AES-GCM`).
  - Node/CLI/MCP: Asynchronous `promisify(pbkdf2)` and `promisify(hkdf)` to prevent blocking the Node.js event loop.

### 2. Deterministic CRDT Synchronization (`@ziphro/crdt`)
- **Model**: Element-Wise Last-Write-Wins (LWW-Element-Set) CRDT.
- **Ordering**: Vector clocks (`Record<string, number>`) track per-device versions.
- **Conflict Resolution**:
  - Dominating vector clock wins.
  - Concurrent vector clocks break ties deterministically using ISO timestamp `updated_at`, with lexicographical task/device ID fallback.
  - Merges task sets across Web, CLI, and MCP without destructive full-blob overwrites.

### 3. API & Infrastructure Hardening
- **Trusted IP Extraction**: `extractTrustedIp()` prioritizes platform-verified header `x-vercel-forwarded-for` (first hop), falling back to `x-forwarded-for` and `127.0.0.1`.
- **Dual-Bucket Rate Limiting**: Auth endpoints limit by both client IP (`ip:${clientIp}`) and normalized account (`acct:${emailHash}`).
- **Fail-Secure Rate Limiting**: Built-in bounded in-memory sliding-window fallback when Redis credentials are missing or fail.
- **Runtime Validation**: Zod schemas validate payload sizes (capped at 5 MB), base64 formats, UUIDs, and enforce monotonic revisions (`expected_revision > current_revision`).
- **CSP**: Removed `'unsafe-eval'` from `vercel.json`.
- **StorageProvider**: Formal `IStorageProvider` abstraction supporting Google Drive REST v3 (`spaces=appDataFolder`), S3/R2 object storage, and database fallback.

---

## Security & Authentication Overhaul (v2.0.0 — November 2026)

### 1. Plaintext Password & Token Elimination (`cli/src/lib/auth.ts`)
- **Vulnerability Remediated**: `~/.ziphro/credentials` previously stored the user's master password (`password = ...`) and sensitive JWT tokens in plaintext when native OS keychain (`keytar`) was absent.
- **Machine-Bound AES-256-GCM Encryption**:
  - Sensitive credential fields (`access_token`, `refresh_token`, `vault_key`) are encrypted at rest using machine-bound AES-256-GCM (`enc:v1:<iv>:<ciphertext>:<tag>`).
  - The local encryption key is derived via `HKDF-SHA256` from a secure random machine seed (`~/.ziphro/.seed`, mode `0o600`) bound to `process.env.USERNAME`, `os.hostname()`, and `process.platform`.
  - Plaintext `password` is **never written or serialized to disk**.
  - **Automated Migration**: On read of legacy INI files, pre-existing `password` entries are used to derive the 32-byte `vault_key`, immediately scrubbed from the file, and saved encrypted without the password.

### 2. Zero-Knowledge Browser-Based MCP Pairing (`ziphro-mcp v2.0.0`)
- **Browser-Based Handshake (`ziphro-mcp auth`)**:
  - Running `npx ziphro-mcp auth` (or `ziphro-mcp auth`) starts an ephemeral local HTTP receiver on `127.0.0.1:3456` and automatically opens the user's browser to `/mcp/authorize`.
  - The web page allows the user to authorize the agent with one click.
  - The client derives an isolated zero-knowledge agent secret (`zs_live_<64-hex>`) via `deriveAccountKeys` and provisions a dedicated device sync token (`zp_live_<64-hex>`) as the API Key via `POST /auth/device`.
  - The browser completes the loop via `GET /callback?api_key=...&api_secret=...&api_url=...`, writing credentials securely to `~/.ziphro/mcp.json` with permissions `0o600`.
- **Elimination of Master Passwords from MCP**:
  - `ZIPHRO_PASSWORD` is completely eliminated from MCP requirements.
  - Authentication is handled exclusively by **API Key** (`ZIPHRO_API_KEY`) and **API Secret** (`ZIPHRO_API_SECRET`).
  - Decryption and encryption of task bundles in `mcp-server/src/crypto.ts` use the 32-byte `encKey` derived from the agent secret directly.
- **Web MCP UI & Documentation Updates**:
  - Updated `src/pages/mcp/index.astro`, `src/pages/mcp/authorize.astro`, `src/pages/docs/mcp-protocol.astro`, `README.md`, and `mcp-server/README.md`.
  - Config snippets for Claude Desktop, Cursor IDE, Windsurf, and Cline now display zero-config or `ZIPHRO_API_KEY` / `ZIPHRO_API_SECRET` formats without password fields.

### 3. Production-Grade Task Sync CRUD Endpoint (`/api/v1/tasks`)
- **Unified REST Endpoint (`src/pages/api/v1/tasks.ts`)**:
  - Implemented a unified, versioned REST endpoint supporting complete CRUD task exchange across Web, CLI, and MCP, adhering strictly to **URL Path Versioning** (`/v1/`) to prevent breaking changes.
  - **`GET /api/v1/tasks`**: Read current task bundle and metadata. Supports `?revision=<num>` for efficient polling without payload transfer.
  - **`POST /api/v1/tasks`**: Create and push new encrypted task revisions with monotonic CAS checking and Zod schema validation.
  - **`PUT /api/v1/tasks`**: Optimistic concurrency updates with `409 REVISION_CONFLICT` payload for deterministic vector-clock CRDT merges.
  - **`PATCH /api/v1/tasks`**: Atomic mutations, task status transitions, and CRDT synchronizations with revision validation.
  - **`DELETE /api/v1/tasks`**: Reset / clear user's encrypted task vault.
  - **`OPTIONS /api/v1/tasks`**: Full CORS negotiation across allowed origins.
- **Client Unification**:
  - `cli/src/lib/api.ts`: Converted `apiUploadSync` and `apiDownloadSync` to `/api/v1/tasks`, added `apiUpdateSync` and `apiDeleteTasks`.
  - `mcp-server/src/index.ts`: Updated `fetchTasks()` and `uploadTasks()` to exchange task bundles via `/api/v1/tasks`.
  - `src/components/DashboardApp.tsx` & `src/components/OnboardingWizard.tsx`: Updated to `/api/v1/tasks`.
  - Legacy `/sync/upload` and `/sync/download` preserved for backward compatibility.

---

## Workspace Structure
- `packages/types`: Domain interfaces (`Task`, `VectorClock`, `EncryptedBlob`, `TaskBundle`, `ApiResponse`).
- `packages/crypto`: Shared async PBKDF2/HKDF key derivation and AES-GCM with AAD.
- `packages/crdt`: Deterministic vector clock and LWW CRDT merge engine.
- `src/`: Astro + React Web dashboard & serverless API routes.
- `cli/`: Ink CLI client (`ziphro`).
- `mcp-server/`: Model Context Protocol server (`ziphro-mcp`).
- `tests/`: Automated Vitest test suites.
- `.github/workflows/`: CI pipeline for linting, typechecking, and automated testing.

---

## Engineering Work Completed (Audit Remediation)

### Vulnerabilities Fixed:
- **SEC-01 (High)**: True zero-knowledge client-side dual-key derivation implemented. Raw passwords eliminated from network payloads to Supabase and API routes; transparent legacy v1 upgrade path preserved.
- **SEC-02 (High)**: Content Security Policy tightened in `vercel.json` with `'unsafe-eval'` removed.
- **SEC-03 (Med-High)**: Spoof-resistant `extractTrustedIp()` header parsing + dual IP & account sliding-window rate limiting + in-memory LRU fallback.
- **SEC-04 (Medium)**: Hardened CLI store writes via `writeStoreSecurely()` using POSIX permissions `0o700` (directory), `0o600` (file), and atomic temp-file rename.
- **SEC-05 (Medium)**: Added AES-256-GCM AAD envelope binding (`userId`, `revision`, `version: 2`) and monotonic revision validation in `sync/upload.ts` with SQL migration `20261108000000_add_revision_to_sync_logs.sql`.
- **SEC-06 (Medium)**: Replaced blocking `pbkdf2Sync`/`hkdfSync` with non-blocking async derivation; centralized crypto logic into `@ziphro/crypto` eliminating code triplication across Web, CLI, and MCP.
- **SEC-07 (Low-Med)**: Added strict Zod schema validation (`UploadPayloadSchema`) capping blobs at 5 MB, removed `POST = GET` aliases on read endpoints, and enforced strict CORS origin matching.

### Architectural Upgrades Implemented:
- **Upgrade 1**: Deterministic LWW-Element-Set CRDT sync engine (`@ziphro/crdt`) integrated into Web Dashboard, CLI, and MCP.
- **Upgrade 2**: Pluggable `StorageProvider` pattern implemented with Google Drive REST v3 (`spaces=appDataFolder`) and S3/R2 providers with database fallback.
- **Upgrade 3**: Monorepo workspaces (`packages/types`, `packages/crypto`, `packages/crdt`) configured in root `package.json`.
- **Upgrade 4**: Automated Vitest unit/integration tests added; GitHub Actions CI workflow created (`.github/workflows/ci.yml`).

---

## UI/UX & Terminal TUI Overhaul (November 2026)

### 1. Terminal User Interface (TUI) & CLI Dashboard Upgrades (`cli/src`)
- **Interactive Command Deck (`InteractiveDashboard.tsx`)**:
  - Activated by default when running `ziphro` in an interactive terminal, or explicitly via `ziphro dashboard` / `ziphro dash` / `ziphro tui`.
  - Built following anti-glitch TUI design principles:
    - Zero UI thread blocking.
    - Responsive terminal column calculations (`process.stdout.columns`) with safe `wrap="truncate"` to prevent layout breakages.
    - Raw-mode detection safety (`isActive: Boolean(process.stdin?.isTTY && typeof process.stdin?.setRawMode === 'function')`).
  - **Live Keyboard Navigation & Actions**:
    - `[↑ / ↓]` or `[k / j]`: Move cursor across tasks with visual focus indicator (`▸`) and highlighted rows.
    - `[Space]` or `[Enter]`: Quick toggle status between `PENDING` -> `IN PROG` -> `DONE`.
    - `[a]`: Inline task creation mode with description input and `[Tab]` priority cycling.
    - `[d]` / `[x]`: Interactive task deletion confirmation dialog.
    - `[p]`: Cycle task priority (`LOW` -> `MEDIUM` -> `HIGH`).
    - `[f]`: Instant status filter toggling (`ALL` -> `PENDING` -> `IN PROG` -> `DONE`).
    - `[/]`: Live search filter mode.
    - `[s]`: Live cloud synchronization trigger with real-time revision feedback.

### 3. Production-Grade TUI Table & Static Wordmark Overhaul (`cli/src`)
- **ASCII Wordmark Optimization (`AsciiHeader.tsx`)**:
  - Eliminated all artificial timer delays, typewriter animations, and neon rainbow color loops (`setInterval`, `WAVE_COLORS`, `taglineChars`, `DIVIDER_COLORS`).
  - Switched to executive production-grade dual-tone block typography: "TASK" in bone white (`#f5f4ef`) and "AIR" in signature Cursor Orange (`#f54e00`).
  - Zero-delay instantaneous rendering on all CLI invocations (`ziphro list`, `ziphro dashboard`, etc.).
  - Added clean metadata subtitle: `✦ CLI · MCP · E2EE VAULT ✦` in muted silver (`#73726c`).
- **Mathematical Table Formation & Exact Alignments (`TaskTable.tsx`)**:
  - Eliminated intra-row `<Separator>` lines that produced broken `+ + + +` line-wrapping artifacts in terminal viewports.
  - Implemented exact mathematical box-drawing borders (`┌`, `┬`, `┐`, `├`, `┼`, `┤`, `└`, `┴`, `┘`, `│`) where every border string and content row measures to the exact identical character width.
  - Cursor `▸ ` is integrated directly into the `ID` column rather than an extra misaligned column or prepended outside the table, preventing row-shifting visual bugs.
  - Added clean status badges (`✓ DONE`, `⟳ IN PROG`, `○ PENDING`) and priority pills (`● HIGH`, `▲ MED `, `◆ LOW `).
- **Responsive Terminal Column Layout**:
  - Dynamically recalculates columns based on `process.stdout.columns` and `on('resize')` events:
    - **Wide (>= 92 cols)**: Displays full 6 columns (`ID`, `TASK DESCRIPTION`, `PRIORITY`, `STATUS`, `DUE`, `TAGS`), allocating all remaining width to `TASK DESCRIPTION`.
    - **Medium (72–91 cols)**: Responsively collapses `TAGS` to preserve task description readability.
    - **Compact (< 72 cols)**: Collapses `TAGS` and `DUE` to guarantee clean monospaced layout without line wraps.
  - Added windowed pagination so long task lists scroll smoothly in interactive dashboard mode.
  - Modernized KPI bar and keybindings bar with executive dark tokens (`#3a3a3c`, `#f54e00`, `#f5f4ef`).

### 5. CLI v2.0.0 Release Milestone
- **Version Bump**: Bumped `ziphro-cli` from v1.0.13 to **v2.0.0** (`cli/package.json`, `cli/src/lib/version.ts`, `cli/src/lib/api.ts`).
- **Unified Design System**: Completely standardized on Cursor Orange (`#f54e00`), Bone White (`#f5f4ef`), and Graphite (`#3a3a3c`).
- **Instant Rendering**: Removed all blocking typewriter animations and neon rainbow loops in favor of executive dual-tone typography.
- **Mathematical Border Perfection**: Responsive `TaskTable` automatically adjusts columns according to viewport width and eliminates row separator visual glitches.
- **Dynamic Version Indicator**: Interactive Dashboard footer displays live `Ziphro v${CLI_VERSION}`.
- **Streamlined Documentation (`README.md`)**: Rewrote project documentation with architectural diagrams, CLI v2.0 command deck reference, zero-knowledge vault overview, and strictly sanitized environment configuration without exposed secrets.

### 4. Unified CLI Brand Design System (`cli/src/lib/theme.ts`)
- **Centralized Brand Palette**:
  - `BRAND.orange`: `#f54e00` (Signature Ziphro / Cursor Orange)
  - `BRAND.white`: `#f5f4ef` (Architectural bone white / primary text)
  - `BRAND.muted`: `#73726c` (Muted graphite / secondary labels)
  - `BRAND.border`: `#3a3a3c` (Hairline graphite border)
  - `BRAND.borderDark`: `#2a2a28` (Divider line)
  - `BRAND.success`: `#22c55e` (Emerald green)
  - `BRAND.warning`: `#eab308` (Amber)
  - `BRAND.error`: `#ef4444` (Crimson red)
  - `BRAND.info`: `#06b6d4` (Electric cyan)
  - `BRAND.tag`: `#a78bfa` (Muted violet / lavender)
- **Unified Command Screens**:
  - `ziphro login`: Card container with `#3a3a3c` border, `#f54e00` prompt arrows, `#f5f4ef` inputs, `#f54e00` masked password bullets, and clean zero-knowledge key derivation feedback.
  - `ziphro whoami`: Modern executive credential card with `#3a3a3c` border, bone white email, `#f54e00` device ID, remaining session badge, and AES-256-GCM status.
  - `ziphro add`: On-brand Spinner and StarBurst in `#f54e00`, semantic priority badges, `#a78bfa` tag badges, and live sync status.
  - `ziphro done`: Success badge in `#22c55e`, `#f54e00` task note highlight, and sync state.
  - `ziphro edit`: Change indicators in `#f5f4ef` with `#f54e00` highlights.
  - `ziphro remove`: Interactive delete confirmation modal with `#ef4444` border and `#22c55e` / `#ef4444` key hints.
  - `ziphro sync`: `#f54e00` orbital spinner, `#f54e00` starburst, and status badges.
  - `ziphro stats`: 4 KPI grid cards with `#3a3a3c` borders, `#f54e00` header, and progress bars.
  - `ziphro upgrade` & `ziphro config`: Unified borders and branded status output.

- **Design Tokens & Foundation** ([`src/styles/global.css`](file:///C:/Users/javal/Videos/TaskAir/src/styles/global.css)):
  - Color palette: Warm cream floor (`#f7f7f4`), warm ink (`#26251e`), white card surfaces (`#ffffff`), 1px hairline borders (`#e6e5e0`).
  - One brand action color: **Cursor Orange** (`#f54e00`). Zero drop shadows across the entire UI.
  - Display typography weight 400 with negative tracking (`display-lg`, `display-md`, `display-sm`).
  - Timeline pastels for tags, columns, and priority pills: `#dfa88f`, `#9fc9a2`, `#9fbbe0`, `#c0a8dd`, `#c08532`.
- **Layout & Navigation** ([`src/layouts/Dashboard.astro`](file:///C:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro)):
  - Header: 64px height, hairline bottom border, warm ink wordmark with Cursor Orange dot.
  - Minimalist navigation links with active underlines in Cursor Orange.
  - Live status pill showing end-to-end encrypted sync state (`#1f8a65`).
- **Kanban & Table Board** ([`src/components/TaskBoard.tsx`](file:///C:/Users/javal/Videos/TaskAir/src/components/TaskBoard.tsx)):
  - Title styled with `display-md` (weight 400, letter-spacing -0.325px, color `#26251e`).
  - Primary CTA button in Cursor Orange `#f54e00`, 8px radius, height 32px/40px.
  - White surface Kanban column cards (`#ffffff`), 12px radius, 1px hairline, with column status dots (`#cfcdc4` backlog, `#c0a8dd` in-progress, `#9fc9a2` done).
  - Minimalist 4px progress bar track in hairline `#e6e5e0` filled with Cursor Orange `#f54e00`.
  - Table view in white surface card with timeline pastel pills and JetBrains Mono monospace IDs.
- **Password Prompt & Loading States** ([`src/components/DashboardApp.tsx`](file:///C:/Users/javal/Videos/TaskAir/src/components/DashboardApp.tsx), [`src/components/ui/LoadingDevSlot.tsx`](file:///C:/Users/javal/Videos/TaskAir/src/components/ui/LoadingDevSlot.tsx)):
  - Master password modal: white card on dark warm ink backdrop blur, display-sm 400 heading, `.form-input` with Cursor Orange focus ring, Atom loader in `#ffffff`.
  - Server loading screen: Atom loader in Cursor Orange `#f54e00`, display-sm 400 title, skeleton columns in white cards with hairline dividers.
  - Toast notification: warm ink `#26251e` background, 8px radius, hairline border, semantic icon colors (`#1f8a65` success, `#c08532` warning, `#cf2d56` error, `#f54e00` info).
- **Drawer & Modal** ([`src/components/TaskDrawer.tsx`](file:///C:/Users/javal/Videos/TaskAir/src/components/TaskDrawer.tsx), [`src/components/TaskModal.tsx`](file:///C:/Users/javal/Videos/TaskAir/src/components/TaskModal.tsx)):
  - White surface cards, 12px radius, hairline borders, no shadows.
  - Priority selector buttons using timeline pastels when active.
  - Notes editor styled with `JetBrains Mono` on `var(--color-canvas-soft)` background.
  - Save button in Cursor Orange `#f54e00`.
- **Empty State & Search Palette** ([`src/components/EmptyDashboard.tsx`](file:///C:/Users/javal/Videos/TaskAir/src/components/EmptyDashboard.tsx), [`src/components/SearchPalette.tsx`](file:///C:/Users/javal/Videos/TaskAir/src/components/SearchPalette.tsx)):
  - White surface card on warm cream floor, sparkling Cursor Orange brand icon.
  - Command palette with fuzzy search, Cursor Orange active border-left highlight, timeline pastels, and JetBrains Mono shortcuts.
- **Analytics & Sub-pages** ([`stats.astro`](file:///C:/Users/javal/Videos/TaskAir/src/pages/dashboard/stats.astro), [`mcp/index.astro`](file:///C:/Users/javal/Videos/TaskAir/src/pages/mcp/index.astro), [`settings/index.astro`](file:///C:/Users/javal/Videos/TaskAir/src/pages/settings/index.astro)):
  - Updated stat cards and charts to white surface cards on warm cream, Atom loader in Cursor Orange, and removed obsolete hardcoded blue/purple gradients.

---

## API Contract & Canonical Documentation (`API.md`) (November 2026)
- **Canonical API Contract**: Created [`API.md`](file:///c:/Users/javal/Videos/TaskAir/API.md) establishing the strict `v2` Zero-Knowledge Hardened Contract between Web, CLI, and MCP clients and the backend.
- **System Health Endpoint**: Implemented `GET /api/health` in [`src/pages/api/health.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/api/health.ts) returning `{ ok: true, status: "ok", version: "v2", cryptoContract: "v2-zero-knowledge", cryptoMinVersion: "2", kdf, cipher, services, time }`.
- **Authentication Endpoints**:
  - `POST /auth/register`: Zero-knowledge registration accepting client-derived `authKey`, `kdfParams`, and seeding initial `v2` encrypted vault.
  - `POST /auth/login`: Authenticates with HKDF-derived `authKey`, returns Web JWT session.
  - `POST /auth/device`: Provisions 90-day device sync tokens (`zp_live_<64-hex>`) stored hashed (`sync_token_hash = SHA-256(token)`) with idempotency caching.
  - `GET /auth/devices` & `DELETE /auth/devices/:deviceId`: Device inventory and immediate revocation endpoints.
  - `GET /auth/me`: Verifies Web JWT or CLI/MCP device tokens, returning `userId`, `authMode`, `deviceId`, and `vaultRevision`.
- **Zero-Knowledge Vault Sync Endpoints**:
  - `GET /sync/status`: Lightweight poll returning current `revision`, `payloadHash`, `updatedAt`, and `hasRemoteBlob`.
  - `GET /sync/download`: Downloads encrypted vault blob with payload hash and device ID.
  - `POST /sync/upload`: Atomically commits encrypted vault with compare-and-swap monotonic revision checking, constant-time `SHA256(ciphertext) === payloadHash` verification, `409 REVISION_CONFLICT` handling, and `Idempotency-Key` replay support (`X-Idempotent-Replay: true`).
- **External Backup & Audit Telemetry**:
  - `POST /backup/drive`: Dedicated external backup endpoint pushing encrypted vault blobs to Google Drive `spaces=appDataFolder`.
  - `POST /mcp/events` & `GET /mcp/events`: Privacy-preserving MCP audit telemetry endpoints backed by Supabase `public.mcp_events` table and PostgreSQL RLS.
- **In-App API Documentation**: Upgraded [`src/pages/docs/api-reference.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/docs/api-reference.astro) to reflect the `v2` cryptographic contract and Cursor Design System styling.
- **Automated Verification**:
  - `npm test`: **26 / 26 tests PASSED** across 5 test suites (`crdt.test.ts`, `crypto.test.ts`, `rateLimit.test.ts`, `validation.test.ts`, `api-v2.test.ts`).
  - `npm run build`: Astro web application build **PASSED (0 errors)** in 6.58s.
  - `npm run --prefix cli build`: CLI build **PASSED (0 errors)** in 3.8s.


---

## UI/UX & Vite Dependency Fixes (November 2026)

### 1. Vite 504 `Outdated Optimize Dep` & Astro Dev-Toolbar Resolution
- **Root Cause**: When dependencies or files in `node_modules` are updated while the dev server is active, Vite's internal `.vite` dependency cache becomes invalidated. Astro's default dev toolbar attempted to load `/@id/astro/runtime/client/dev-toolbar/entrypoint.js` against stale pre-bundled hashes, resulting in HTTP 504 `net::ERR_ABORTED`.
- **Fix Applied**:
  - Deleted stale `node_modules/.vite` cache directory.
  - Configured `devToolbar: { enabled: false }` in [`astro.config.mjs`](file:///c:/Users/javal/Videos/TaskAir/astro.config.mjs) to disable the unnecessary dev toolbar client injection.
  - Configured `vite.server.fs.strict = false` in [`astro.config.mjs`](file:///c:/Users/javal/Videos/TaskAir/astro.config.mjs).
  - Added `"dev:clean": "astro dev --force"` in [`package.json`](file:///c:/Users/javal/Videos/TaskAir/package.json) to allow force-clearing the cache at any time.

### 2. UI/UX Polish & Bug Fixes
- **Brand Logo Visibility**: Fixed critical bug in [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro) and [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro) where `<span class="text-logo-brand" style="color: #FFFFFF;">` rendered "Task" invisibly against the warm cream background; replaced with warm ink text logo.
- **Zero Browser Popups**: Eliminated all jarring browser `alert()` and `confirm()` dialogs on auth and dashboard layouts:
  - In [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro) and [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro), errors are rendered inside styled in-card banner components (`#error-banner`) with semantic error colors.
  - In [`src/layouts/Dashboard.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro), replaced the native `confirm()` with a smooth profile popover menu displaying user email, zero-knowledge vault status, settings link, and styled Sign Out action.
- **Theme Color & Mobile UX**:
  - Updated `<meta name="theme-color" content="#f7f7f4" />` in [`src/layouts/Base.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Base.astro) to match the warm cream floor.
  - Enabled smooth horizontal scrolling navigation on mobile for [`src/layouts/Dashboard.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro).
- **Password Strength Indicator**: Refactored password strength indicator in [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro) to use Cursor design system timeline pastel tokens (`--color-timeline-done`, `--color-timeline-thinking`, `--color-timeline-grep`, `--color-semantic-success`).
- **Synchronized Ciphertext Hashes**: Updated [`src/components/DashboardApp.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/DashboardApp.tsx) to compute `checksum(blob.ciphertext)` and submit both `payloadHash` and `checksum` to `/sync/upload`.


---

## Web Page UI & UX Design Overhaul (November 2026)

### 1. Design Token & Global Styles Remediation ([`src/styles/global.css`](file:///c:/Users/javal/Videos/TaskAir/src/styles/global.css))
- **Missing Spacing Tokens**: Added `--space-4xl: 64px` and `--space-5xl: 80px`. Previously missing tokens caused multiple full-width sections across `index.astro`, `about.astro`, and `changelog.astro` to drop padding entirely, resulting in crowded, zero-margin section layouts.
- **Missing Layout & Utility Classes**:
  - `.container`: Defined max-width 1200px container with responsive side gutters (`--space-lg`), eliminating unconstrained viewport stretching on wide screens.
  - `.mesh-gradient`: Added subtle warm radial gradient (`rgba(245, 78, 0, 0.035)` and `rgba(192, 168, 221, 0.04)`) enhancing hero visual depth while preserving the warm cream floor.
  - `.card-marketing`: Structured 1px hairline cards with 12px radius, 24px padding, and subtle hover borders.
  - `.code-mockup`: Created dedicated dark terminal mockup styling (`#181816`, 1px hairline `#2e2c26`, macOS traffic light controls, monospaced typography). Prevents terminal and crypto code text from rendering white-on-cream.
  - `.caption-mono`: Standardized JetBrains Mono uppercase badge and column label styling.
  - `.badge`, `.badge-accent`, `.badge-blue`, `.badge-success`: Defined clean hairline pill badges.
  - `.nav-cta-login` & `.nav-cta-signup`: Styled desktop header authentication buttons.
  - `.hairline`: Defined 1px hairline horizontal divider.
  - `.display-xl`, `.body-lg`, `.body-md-strong`: Standardized responsive typography hierarchy.

### 2. Landing Page UI/UX Transformation ([`src/pages/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/index.astro))
- **Dark Showcase Band Redesign**: Replaced full-bleed screaming orange background (`var(--color-primary)`) with deep ink (`#181816`, border `#2e2c26`), restoring the intended high-contrast developer spotlight for zero-knowledge encryption and authenticated AAD envelope binding.
- **Interactive Terminal Preview**: Fixed terminal preview visibility with `#181816` mockup container, macOS window chrome, and sequential typing animation.
- **Responsive Mobile Navigation**: Built collapsible mobile drawer with hamburger toggle button (`.mobile-nav-toggle`), providing mobile visitors full access to Dashboard, Analytics, MCP, Settings, Docs, and Auth actions.
- **Social Proof Strip Accessibility**: Replaced low-contrast `#cfcdc4` text with legible `var(--color-body)` on warm cream floor, achieving WCAG AA contrast.
- **Pricing & Footer Polish**: Replaced clashing `#0070f3` electric blue checkmarks and operational dots with semantic success green (`#1f8a65`).

### 3. Animation Engine Resilience ([`src/scripts/landing-animations.js`](file:///c:/Users/javal/Videos/TaskAir/src/scripts/landing-animations.js))
- **Document Ready Safeguard**: Wrapped animation setup in `document.readyState === 'loading'` check to ensure animations execute immediately if client-side hydration or deferred scripts load after `DOMContentLoaded`.
- **Selector Scoping Fixes**:
  - Eliminated global `.container span` observer that was inadvertently zeroing opacity across every span on the page (brand logos, nav items, badges). Re-scoped strictly to `.social-proof-strip .proof-item`.
  - Re-scoped pricing card animation specifically to `.pricing-card` instead of the first child `div` (which was the pill badge).
  - Added fallback in `runTerminalAnimation` so terminal output lines are never stuck permanently hidden.

### 4. Cohesive Sub-Pages & Live Demo Alignment
- **Live Demo ([`src/pages/demo.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/demo.astro))**: Replaced jarring `#0070f3` to `#7928ca` gradient banners and progress bars with warm cream floor, hairline card surfaces, timeline pastel pills, and Cursor Orange accents.
- **About Page ([`src/pages/about.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/about.astro))**: Upgraded mission card to deep ink (`#181816`), corrected key derivation metrics to 600,000 PBKDF2 iterations, and standardized cards.
- **Changelog ([`src/pages/changelog.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/changelog.astro))**: Added v2.0.0 release notes and aligned timeline badges and cards to the design system.
- **Getting Started ([`src/pages/docs/getting-started.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/docs/getting-started.astro))**: Replaced legacy gradients with hairline cards and updated cryptographic parameters to match the v2 audit.

### 5. Developer-Focused UI/UX, Interactive Components & Brand System (November 2026)

- **Vector Brand Identity & Favicon Replacement**:
  - Replaced legacy 2.1 MB binary favicon with an ultra-lightweight geometric SVG ([`public/favicon.svg`](file:///c:/Users/javal/Videos/TaskAir/public/favicon.svg)) featuring a stylized "T", terminal chevron flight vector, and Cursor Orange accent node.
  - Created vector brand asset ([`public/logo.svg`](file:///c:/Users/javal/Videos/TaskAir/public/logo.svg)) and reusable Astro component ([`src/components/ZiphroLogo.astro`](file:///c:/Users/javal/Videos/TaskAir/src/components/ZiphroLogo.astro)) with `sm`, `md`, `lg` sizes and an optional `E2EE` pill badge.
  - Unified header/auth branding across [`src/pages/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/index.astro), [`src/layouts/Dashboard.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro), [`src/layouts/DocsLayout.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/DocsLayout.astro), [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro), and [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro).

- **Interactive Developer Hero Deck ([`src/components/DeveloperHeroDeck.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/DeveloperHeroDeck.tsx))**:
  - Built a 3-tab interactive developer workstation in the hero section:
    1. **CLI Terminal**: Interactive command switcher (`ziphro add`, `list`, `tui`, `sync`) with realistic terminal outputs and Ink TUI styling.
    2. **MCP Protocol Inspector**: Visual stdio inspector showing autonomous AI agents interacting with Ziphro tools via JSON-RPC.
    3. **Live In-Browser Crypto Sandbox**: Executes real `crypto.subtle` AES-256-GCM encryption in the user's browser, displaying raw ciphertext, 12-byte IV, 16-byte GCM tag, and AAD envelope binding. Includes an interactive "Test Bit Tamper" feature demonstrating instant cryptographic authentication rejection.

- **Developer Feature Bento Grid ([`src/components/InteractiveBento.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/InteractiveBento.tsx))**:
  - Interactive 5-card grid showcasing core engineering pillars:
    1. *Terminal-Native First*: Clickable TUI task list with real-time status flipping (`PENDING` -> `IN_PROG` -> `DONE`).
    2. *Zero-Knowledge Dual-Key Derivation*: Visual breakdown of PBKDF2 600,000 iterations splitting into client-held `encKey` and server `authSecret`.
    3. *CRDT Vector Clocks*: Interactive multi-device simulator demonstrating concurrent edits without write loss.
    4. *Model Context Protocol (MCP)*: Native AI agent tool caller and JSON inspector.
    5. *Pluggable Cloud Storage*: Real-time toggle between Google Drive `appDataFolder`, S3/R2 object storage, and Supabase RLS.

- **Developer Quickstart Hub ([`src/components/QuickstartHub.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/QuickstartHub.tsx))**:
  - Package manager tab switcher (`npm`, `pnpm`, `yarn`, `npx`) with one-click copy and animated confirmation state.

### 6. Dark Theme Overhaul & React Bits <GradientASCII /> Footer Integration (November 2026)

- **Dark Theme Conversion ([`src/styles/global.css`](file:///c:/Users/javal/Videos/TaskAir/src/styles/global.css))**:
  - Re-architected design tokens to a sleek obsidian dark palette (`--color-canvas: #090908`, `--color-canvas-soft: #111110`, `--color-surface-card: #121211`, `--color-hairline: #22221f`, `--color-ink: #f5f4ef`, `--color-body: #a4a298`).
  - Added `--color-header-bg: rgba(9, 9, 8, 0.88)` for frosted dark glass navigation across [`src/pages/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/index.astro), [`src/layouts/Dashboard.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro), [`src/layouts/DocsLayout.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/DocsLayout.astro), and [`src/pages/demo.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/demo.astro).
  - Modernized `.mesh-gradient` with subtle ambient Cursor Orange (`rgba(245, 78, 0, 0.12)`) and cyan glows against deep dark canvas.
  - Updated `<meta name="theme-color">` to `#090908` in [`src/layouts/Base.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Base.astro).
  - Upgraded badges, buttons, form inputs, and error/warning banners across [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro) and [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro) for dark mode contrast.

- **React Bits <GradientASCII /> Component ([`src/components/GradientASCII.jsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/GradientASCII.jsx), [`src/components/GradientASCII.css`](file:///c:/Users/javal/Videos/TaskAir/src/components/GradientASCII.css))**:
  - Integrated the official WebGL2 React Bits `GradientASCII` shader component.
  - Implemented multi-pass rendering (Field, Halo, Blur, Composite) with character atlas generation, custom hash functions, ray noise, LAB color conversion, mouse trail scramble, and click wave effects.

- **Footer ASCII Banner & Synchronized Revealing Typography ([`src/components/FooterAsciiBanner.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/FooterAsciiBanner.tsx))**:
  - Hosted `GradientASCII` background with a cyber dark horizon curve (`['#090908', '#2b1002', '#f54e00', '#ffa66d', '#38bdf8']`).
  - **Full-Page Edge-to-Edge Layout**: Enlarged from a constrained 1200px boxed card to an expansive cinematic full-viewport section (`width: 100%`, `min-height: 85vh`) with unconstrained ASCII canvas.
  - **Vector Text Fix**: Eliminated browser-dependent CSS `background-clip: text` rectangle rendering bugs (which previously rendered solid white/orange bounding blocks) by implementing native SVG `<text>` with `<tspan>` nodes and vector `<linearGradient>` fills (`#ziphroSilverGrad` and `#ziphroOrangeGrad`). Letters render with 100% precision and zero box artifacts across all browsers.
  - **Bidirectional Scroll-Driven Reload**:
    - `FooterAsciiBanner` tracks viewport entry and window scroll position. When users scroll back to top (`window.scrollY < 100`), the animation resets cleanly so scrolling back down triggers the full 2.4s decode sequence again.
    - Updated `GradientASCII.jsx` to reset `introClock = 0` whenever re-entering view after scrolling away.
    - Updated `landing-animations.js` to reload all landing page section entrance animations (feature cards, encryption showcase, tools grid, pricing) whenever users return to the home hero.

### 7. Auth Loop Elimination & Structured Server Telemetry (November 2026)
- **Infinite Redirect Loop Elimination**:
  - *Root Cause*: `src/layouts/Base.astro` checked `localStorage` for `sb-*-auth-token` and immediately redirected `/login` and `/register` to `/dashboard`. Meanwhile, `/dashboard` (`DashboardApp.tsx`) verified the session via `supabase.auth.getSession()` and found `session === null`, bouncing back to `/login` without purging the stale token. This created an infinite 10ms loop.
  - *Fix Applied*:
    - Removed premature unverified redirection for `/login` and `/register` in [`src/layouts/Base.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Base.astro).
    - Added an automatic loop-breaker tracking redirect frequency in `sessionStorage` (clearing stale tokens and breaking loop if $\ge 2$ redirects happen within 2000ms).
    - Immediate expiration check in `hasSession()` to purge expired tokens before navigation.
    - In [`src/components/DashboardApp.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/DashboardApp.tsx), purged `localStorage` auth tokens before navigating to `/login` when `!session`.
    - Wrapped `loadUserInitial()` in [`src/layouts/Dashboard.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro) in a safe try-catch.
    - Updated [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro) and [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro) to only navigate on explicit `SIGNED_IN` events.
- **Structured Server Middleware & Auth Logging**:
  - Implemented Astro server middleware in [`src/middleware.ts`](file:///c:/Users/javal/Videos/TaskAir/src/middleware.ts) intercepting all requests to `/auth`, `/sync`, `/api`, `/dashboard`, `/login`, `/register`, and `/mcp`. Logs client IP (with verified proxy headers), method, path, HTTP status, and duration (ms) with ANSI status tags (`✅ [OK 2xx]`, `⚠️ [WARN 4xx]`, `❌ [ERR 5xx]`).
  - Added structured audit logs in [`src/pages/auth/login.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/login.ts) and [`src/pages/auth/register.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/register.ts) (`[AUTH:LOGIN]` and `[AUTH:REGISTER]`) capturing IP, email hashes, rate-limiter outcomes, Supabase responses, and error traces.

### 8. Dashboard Blank Screen Remediation & React 19 Hydration Fixes (November 2026)
- **Root Cause Analysis**:
  1. *React 19 Style Hoisting Conflict*: The external library `loading-dev` injected `<style href="ld-atom" precedence="loading-dev">` into the React tree. In React 19, stylesheets with `precedence` require special document head coordination. Inside Astro islands (`@astrojs/react`), this triggered hydration reconciliation mismatches, causing React 19 to crash and unmount the entire component tree, leaving `<main>` blank.
  2. *Syntax Glitch in `DashboardApp.tsx`*: A duplicated finally block caused an esbuild compilation failure, generating a `<vite-error-overlay>` that masked the dashboard UI.
  3. *Uncaught Exceptions Without Error Boundary*: React unmounted on any network or crypto exception due to the lack of an Error Boundary.
  4. *Auth Race Condition on Login/Register*: `supabase.auth.onAuthStateChange` triggered navigation to `/dashboard` before `sessionStorage.setItem('ziphro_master_password', password)` had executed, causing the dashboard to load without the cached password.
  5. *Nested `<main>` Tags*: `Dashboard.astro` nested a `<main>` element inside `Base.astro`'s `<main id="main-content">`, creating invalid HTML5 landmark nesting.
- **Fixes Applied**:
  - **Native Zero-Dependency SVG `Atom` Spinner** ([`src/components/ui/LoadingDevSlot.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/ui/LoadingDevSlot.tsx)): Replaced `loading-dev` with an internal, 100% SVG vector three-ring orbital loader in Cursor Orange `#f54e00`. Completely eliminates all React 19 `<style precedence>` hoisting conflicts and hydration failures.
  - **Self-Healing Error Boundary** ([`src/components/DashboardApp.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/DashboardApp.tsx), [`src/pages/dashboard/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/dashboard/index.astro)): Built and integrated `DashboardErrorBoundary` to catch any transient errors and render an obsidian-styled recovery card with "Reload Workspace" and "Sign Out" actions instead of blank screen unmounts.
  - **Atomic Password Pre-caching**: In [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro) and [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro), `sessionStorage.setItem('ziphro_master_password', password)` now runs synchronously before invoking `signInWithPassword` / `signUp`, eliminating redirect race conditions.
  - **Resilient Device & Vault Loading**: Added a 3.5s timeout on device registration and an 8.0s timeout with `AbortController` on vault downloads in `DashboardApp.tsx`, preventing infinite loading lock-ups.
  - **Obsidian Dark Mode Password Prompt**: Restyled `PasswordPrompt` with high-contrast card styling (`#121211`, hairline border `#22221f`, text `#f5f4ef`) and added a fallback "Switch account / Sign out" button.
  - **Landmark Cleanup**: Replaced nested `<main>` in [`src/layouts/Dashboard.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro) with `<section id="dashboard-content-area">`.
  - **Safe UUID Helper**: Implemented `safeRandomId()` with fallback for non-secure / restricted contexts.
  - **CLI Runtime & Build Hardening**: Fixed missing `await checksum()` calls across CLI commands (`add`, `done`, `edit`, `remove`, `sync`, `InteractiveDashboard`). Resolved Ink 5 / React 18 module isolation and added root workspace scripts `"cli": "node cli/dist/index.js"` and `"cli:dev": "node --import tsx/esm cli/src/index.ts"`.

### 9. Build & Test Verification
- `npm run build`: Production server build succeeded (Astro + Vercel adapter, 0 errors).
- `npm run --prefix cli build`: Bundled `ziphro-cli@2.0.0` (`cli/dist/index.js`, `cli/dist/index.d.ts`).
- `npm run --prefix mcp-server build`: Bundled `ziphro-mcp@2.0.0` (`mcp-server/dist/index.js`).
- `npm test`: All 28 tests passed across 5 test suites (`tests/validation.test.ts`, `tests/api-v2.test.ts`, `tests/crdt.test.ts`, `tests/rateLimit.test.ts`, `tests/crypto.test.ts`).

### 10. Full Rebrand to Ziphro & New Visual Identity (November 2026)
- **Trademark-Cleared Rename (`TaskAir` → `Ziphro`)**:
  - Renamed root package (`ziphro`), workspace libraries ([`@ziphro/types`](file:///c:/Users/javal/Videos/TaskAir/packages/types/package.json), [`@ziphro/crdt`](file:///c:/Users/javal/Videos/TaskAir/packages/crdt/package.json), [`@ziphro/crypto`](file:///c:/Users/javal/Videos/TaskAir/packages/crypto/package.json)), CLI ([`ziphro-cli`](file:///c:/Users/javal/Videos/TaskAir/cli/package.json) / binary `ziphro`), and MCP server ([`ziphro-mcp`](file:///c:/Users/javal/Videos/TaskAir/mcp-server/package.json)).
  - **Clean-Break Cryptographic Domains & Tokens**: Switched HKDF info strings to `'ziphro-auth-v2'`, `'ziphro-encryption-v2'`, and `'ziphro-encryption'` ([`packages/crypto/src/web.ts`](file:///c:/Users/javal/Videos/TaskAir/packages/crypto/src/web.ts), [`packages/crypto/src/node.ts`](file:///c:/Users/javal/Videos/TaskAir/packages/crypto/src/node.ts)), and device/secret token prefixes to `zp_live_` and `zs_live_` ([`src/pages/auth/device.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/device.ts), [`src/pages/auth/me.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/me.ts), [`mcp-server/src/crypto.ts`](file:///c:/Users/javal/Videos/TaskAir/mcp-server/src/crypto.ts)).
  - **Clean-Break Paths, Env Vars & Storage**: Switched local vault directory to `~/.ziphro`, env vars to `ZIPHRO_API*` / `ZIPHRO_TOKEN` / `ZIPHRO_PASSWORD`, storage/cookie/session keys to `ziphro_*` / `__ziphro_*`, CORS/endpoint domains to `ziphro.vercel.app` / `api-ziphro.vercel.app` / `ziphro.dev`, and CSS animations to `ziphro-*`.
- **New Ziphro Geometric "Z" Logo & Wordmarks**:
  - Designed new obsidian `#181816` geometric **"Z" cipher emblem** preserving the bone-white (`#f7f7f4` / `#f5f4ef`) and Cursor Orange (`#f54e00` → `#ff7b39`) palette in [`src/components/ZiphroLogo.astro`](file:///c:/Users/javal/Videos/TaskAir/src/components/ZiphroLogo.astro) (replacing `TaskAirLogo.astro`), [`public/favicon.svg`](file:///c:/Users/javal/Videos/TaskAir/public/favicon.svg), [`public/logo.svg`](file:///c:/Users/javal/Videos/TaskAir/public/logo.svg), [`public/site.webmanifest`](file:///c:/Users/javal/Videos/TaskAir/public/site.webmanifest), and regenerated PNG/ICO assets (`favicon-96x96.png`, `apple-touch-icon.png`, `web-app-manifest-192x192.png`, `web-app-manifest-512x512.png`, `favicon.ico`, `logo.png`).
  - Updated CLI block ASCII wordmark (`ZIPH` white + `RO` orange) in [`cli/src/components/AsciiHeader.tsx`](file:///c:/Users/javal/Videos/TaskAir/cli/src/components/AsciiHeader.tsx), CLI help banner in [`cli/src/index.ts`](file:///c:/Users/javal/Videos/TaskAir/cli/src/index.ts), root [`README.md`](file:///c:/Users/javal/Videos/TaskAir/README.md), and animated SVG footer banner (`TARGET_WORD = 'ZIPHRO'`) in [`src/components/FooterAsciiBanner.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/FooterAsciiBanner.tsx).

### 11. Device Registration Bearer Auth Propagation Fix (November 2026)
- **Root Cause**: `POST /auth/device` in [`src/pages/auth/device.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/device.ts) resolved `user` from an incoming `Authorization: Bearer` token or `signInWithPassword`, then constructed a fresh unauthenticated `getSupabaseClient()` for `.from('devices').upsert(...)`, triggering Supabase RLS failures (`new row violates row-level security policy for table "devices"`).
- **Fixes Applied**:
  - Extracted [`extractBearerToken`](file:///c:/Users/javal/Videos/TaskAir/src/lib/supabase.ts#L49-L52) in [`src/lib/supabase.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/supabase.ts) so `getSupabaseClient` and `getDatabaseClient` strip `Bearer ` prefixes case-insensitively and omit empty `Authorization` headers.
  - Added [`authenticateDeviceCaller`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/device.ts#L23-L85) in [`src/pages/auth/device.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/device.ts) so `POST /auth/device` reuses the validated Bearer client or propagates the `signInWithPassword` session `access_token` onto the Supabase client performing the `public.devices` upsert.
  - Added [`tests/auth-device.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/auth-device.test.ts) covering case-insensitive Bearer normalization, Bearer token propagation, `email` + `authKey` session propagation, and `401` rejections.
- **Verification**:
  - `npm test`: **33 / 33 tests PASSED** across 6 test files (`tests/auth-device.test.ts`, `tests/api-v2.test.ts`, `tests/crdt.test.ts`, `tests/crypto.test.ts`, `tests/rateLimit.test.ts`, `tests/validation.test.ts`).
  - `npm run build`: Astro production server build **PASSED (0 errors)** in 12.19s.
  - Live `POST /auth/device` smoke check against local Astro dev + Supabase RLS returned HTTP `201` (`zp_live_` token issued) for both Bearer JWT auth and `{ email, authKey }` auth.

### 12. Missing `sync_logs.revision` / `file_id` Schema Fallback & Upsert Conflict Fix (November 2026)
- **Root Cause**: The configured remote Supabase `public.sync_logs` table had columns `["user_id", "device_id", "encrypted_blob", "checksum", "updated_at"]` (without `revision` from `20261108000000_add_revision_to_sync_logs.sql` or `file_id`), causing `GET /api/v1/tasks` (and related sync routes) to return HTTP `400` (`STORAGE_ERROR`: `column sync_logs.revision does not exist`). Additionally, `sync_logs` enforces unique constraint `sync_logs_user_unique`, requiring `{ onConflict: 'user_id' }` on upserts.
- **Fixes Applied**:
  - Created [`src/lib/syncLogs.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/syncLogs.ts) with [`detectMissingSyncLogsColumn`](file:///c:/Users/javal/Videos/TaskAir/src/lib/syncLogs.ts#L24-L38), [`resolveSyncRevision`](file:///c:/Users/javal/Videos/TaskAir/src/lib/syncLogs.ts#L44-L61), [`fetchUserSyncLog`](file:///c:/Users/javal/Videos/TaskAir/src/lib/syncLogs.ts#L76-L111), and [`upsertUserSyncLog`](file:///c:/Users/javal/Videos/TaskAir/src/lib/syncLogs.ts#L117-L147).
  - Updated [`src/pages/api/v1/tasks.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/api/v1/tasks.ts), [`src/pages/sync/download.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/sync/download.ts), [`src/pages/sync/status.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/sync/status.ts), [`src/pages/sync/upload.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/sync/upload.ts), [`src/pages/auth/me.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/me.ts), [`src/pages/auth/register.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/register.ts), and [`src/pages/backup/drive.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/backup/drive.ts) to use the shared helper so missing `revision`/`file_id` columns fall back seamlessly to `encrypted_blob.revision` and `upsert` always passes `{ onConflict: 'user_id' }`, while automatically using native DB columns once migrations are applied.
  - Added [`tests/sync-logs.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/sync-logs.test.ts) covering missing-column detection (`42703` / `PGRST204`), revision fallback resolution, read/write retry loops, and Postgres error propagation.
- **Verification**:
  - `npm test`: **38 / 38 tests PASSED** across 7 test files.
  - `npm run build`: Astro production server build verified cleanly after all code edits.
  - Live local Astro dev + Supabase verification returned HTTP `200` across `GET /api/v1/tasks`, `POST /api/v1/tasks` (`revision` 1 → 2 with AES-GCM AAD decryption), `GET /sync/status`, `GET /sync/download`, and `GET /auth/me`.

### 13. Analytics v2 AAD Decryption & Browser/Cross-Tab Vault Session Persistence (November 2026)
- **Root Causes**:
  1. [`src/pages/dashboard/stats.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/dashboard/stats.astro) queried `sync_logs` directly without `revision` and called `decrypt(data.encrypted_blob, pwd)` without `{ userId, revision, version: 2 }` AAD metadata, causing AES-GCM authentication tag failure even with the correct master password and wiping `sessionStorage.removeItem('ziphro_master_password')` for the entire session. It also still imported `Atom` from `loading-dev`.
  2. [`src/pages/settings/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/settings/index.astro) had the same unbound `decrypt` issue in Backup Export and Key Rotation (plus direct `sync_logs` upserts with `file_id: 'supabase'` and plaintext checksums).
  3. Vault unlock state relied solely on per-tab `ziphro_master_password` in `sessionStorage` without `userId` isolation, derived `encKey` caching, cross-tab synchronization, or distinction between `VaultDecryptError` and transient network/HTTP errors.
- **Fixes Applied**:
  - **Shared Scoped Vault Session Manager** ([`src/lib/vaultSession.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts)): Added [`getVaultSession`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts#L75-L108), [`setVaultSession`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts#L114-L139), [`clearVaultSession`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts#L144-L152), [`requestCrossTabVaultSession`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts#L158-L211), and [`initVaultSessionSync`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts#L217-L250) using `userId`-scoped `ziphro_vault_session` (plus legacy `ziphro_master_password` upgrade compatibility), cached 32-byte `encKeyB64` in `sessionStorage`, and `BroadcastChannel('ziphro-vault-session')` cross-tab session sharing and sign-out lock propagation.
  - **Shared v2 AAD Vault Client** ([`src/lib/vaultClient.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultClient.ts)): Added [`fetchAndDecryptUserVault`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultClient.ts#L42-L134), [`encryptVaultPayload`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultClient.ts#L140-L159), [`VaultDecryptError`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultClient.ts#L5-L10), and [`VaultRequestError`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultClient.ts#L12-L19) backed by `/api/v1/tasks` with cached `encKey` fast-path decryption and explicit separation of decryption errors vs network/HTTP errors.
  - **Analytics & Protected Pages Wired**:
    - [`src/layouts/Dashboard.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro): Initializes `initVaultSessionSync()` and clears sibling tabs on sign-out via `clearVaultSession()`.
    - [`src/pages/dashboard/stats.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/dashboard/stats.astro): Switched `Atom` to [`LoadingDevSlot.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/ui/LoadingDevSlot.tsx), adopted `requestCrossTabVaultSession` and `fetchAndDecryptUserVault`, and added non-destructive retry handling when `VaultRequestError` occurs.
    - [`src/components/DashboardApp.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/DashboardApp.tsx): Adopted `requestCrossTabVaultSession`, `fetchAndDecryptUserVault`, and `encryptVaultPayload`, preserving sessions across reload/network errors and clearing only on `VaultDecryptError` or explicit sign-out.
    - [`src/pages/settings/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/settings/index.astro): Updated Key Rotation and Backup Export to use `fetchAndDecryptUserVault`, `encryptVaultPayload`, `POST /api/v1/tasks`, `setVaultSession`, and `clearVaultSession`.
    - [`src/pages/mcp/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/mcp/index.astro), [`src/pages/mcp/authorize.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/mcp/authorize.astro), [`src/pages/cli-auth.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/cli-auth.astro), and [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro): Adopted shared `vaultSession` helpers so a single browser unlock persists across dashboard, analytics, settings, MCP, and CLI auth pages.
  - Added [`tests/vault-session.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/vault-session.test.ts) covering session scoping, legacy key upgrades, cross-tab `BroadcastChannel` grants and locks, v2 AAD decryption with cached `encKeyB64` reuse, and `VaultDecryptError` vs `VaultRequestError` differentiation.
- **Verification**:
  - `npm test`: **45 / 45 tests PASSED** across 8 test files (`tests/vault-session.test.ts` + existing 7 suites).
  - `npm run build`: Astro production server build **Complete!** (`Server built in 13.60s`, 0 errors).
  - Live Astro dev (`port 4322`) + Supabase verification confirmed HTTP `200` across protected routes and verified live v2 AAD vault decryption (`revision=3`, `tasks=3`) across dashboard unlock, same-tab analytics navigation, and cross-tab session sharing without re-prompting.

### 14. Option 2 Maximum Memory-Only Security & Platform Hardening (November 2026)
- **Zero-Persistence Non-Extractable RAM Vault Keys**:
  - Updated [`packages/crypto/src/web.ts`](file:///c:/Users/javal/Videos/TaskAir/packages/crypto/src/web.ts) and [`src/lib/crypto.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/crypto.ts) with `importVaultCryptoKey` / `deriveVaultCryptoKey` creating WebCrypto `AES-GCM` keys with `extractable: false`, zero-filling intermediate key bytes immediately, and supporting `CryptoKey` directly in `encrypt`/`decrypt` (`v2` AAD).
  - Re-architected [`src/lib/vaultSession.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts) to store unlocked keys strictly in JS RAM (`memorySessions`) with **zero** `sessionStorage` / `localStorage` persistence, a 15-minute inactivity auto-lock (`DEFAULT_VAULT_IDLE_TIMEOUT_MS`), an 8-hour absolute cap (`DEFAULT_VAULT_MAX_AGE_MS`), reactive [`subscribeVaultLock`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts#L158-L163) UI clearing, structured-cloned `CryptoKey` sharing over `BroadcastChannel` (rejecting extractable keys), and [`purgeLegacyVaultStorage`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts#L129-L137).
  - Updated [`src/lib/vaultClient.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultClient.ts), [`src/layouts/Base.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Base.astro) (`<ClientRouter />`), [`src/layouts/Dashboard.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro) (header `RAM Vault` status + 1-click `#lock-vault-btn`), [`src/components/DashboardApp.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/DashboardApp.tsx), [`src/pages/dashboard/stats.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/dashboard/stats.astro), [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro), [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro), and [`src/components/OnboardingWizard.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/OnboardingWizard.tsx) so unlocked RAM keys persist smoothly across Astro SPA navigation while instantly vanishing on tab close, refresh, idle timeout, or lock.
- **XSS, Open-Redirect & Callback Hardening**:
  - Added [`src/lib/security.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/security.ts) providing [`validateLoopbackCallbackUrl`](file:///c:/Users/javal/Videos/TaskAir/src/lib/security.ts#L8-L26), [`validateLoopbackPort`](file:///c:/Users/javal/Videos/TaskAir/src/lib/security.ts#L31-L38), and [`sanitizeDisplayLabel`](file:///c:/Users/javal/Videos/TaskAir/src/lib/security.ts#L43-L47).
  - Eliminated DOM XSS `innerHTML` sinks via safe DOM/`textContent` builders in [`src/pages/settings/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/settings/index.astro), [`src/pages/mcp/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/mcp/index.astro), [`src/pages/cli-auth.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/cli-auth.astro), and [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro).
  - Restricted [`src/pages/cli-auth.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/cli-auth.astro) and [`src/pages/mcp/authorize.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/mcp/authorize.astro) strictly to HTTP loopback targets (`127.0.0.1` / `localhost` / `[::1]`, ports `1–65535`) with transient password confirmation; enforced relative `redirect` path validation on [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro) and [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro).
- **CSP, HTTP Security Headers & Backend Input Validation**:
  - Configured production SHA-256 hash-based `security.csp` (no `'unsafe-inline'` `script-src`) with `@astrojs/vercel` `staticHeaders: true` in [`astro.config.mjs`](file:///c:/Users/javal/Videos/TaskAir/astro.config.mjs) and trimmed [`vercel.json`](file:///c:/Users/javal/Videos/TaskAir/vercel.json) to `frame-ancestors 'none'; object-src 'none'; base-uri 'self';` alongside HSTS/XFO/XCTO/RP/Permissions-Policy headers.
  - Emitted `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, and `Cache-Control: no-store, no-cache, must-revalidate, private` on auth/API/dashboard routes in [`src/middleware.ts`](file:///c:/Users/javal/Videos/TaskAir/src/middleware.ts).
  - Hardened [`src/pages/auth/device.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/device.ts) and [`src/pages/auth/devices/[id].ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/devices/%5Bid%5D.ts) with Zod `DevicePostSchema`, explicit `platform` allowlist (`cli`, `mcp`, `web`, `desktop`, `mobile`), `sanitizeDisplayLabel`, `deviceId` regex validation, and `?all=true` bulk device revocation support.
- **Verification**:
  - `npm test`: **51 / 51 tests PASSED** across 9 test files (including [`tests/vault-session.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/vault-session.test.ts), [`tests/security.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/security.test.ts), and [`tests/auth-device.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/auth-device.test.ts)).
  - `npm run build`: Astro production Vercel build **Complete!** (`13.43s`, `PROD_CSP_HASHES: 8`, `hasUnsafeInline: false`).
  - Live port `4322` end-to-end check verified HTTP `200` routes, security/no-store headers, live API `400` input rejection, `extractable=false` (`exportKey` blocked), `sessionStorageKeys=0`, and v2 AAD decryption (`revision=3`, `tasks=3`) across dashboard unlock, same-tab analytics, and cross-tab `BroadcastChannel` grant.

### 15. Split-Screen Modern Login / Sign-Up Auth UI (November 2026)
- **Unified Split-Screen Experience ([`src/components/AuthSplitExperience.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/AuthSplitExperience.tsx), [`src/styles/auth.css`](file:///c:/Users/javal/Videos/TaskAir/src/styles/auth.css))**:
  - Built a responsive 2-panel authentication flow adhering to Ziphro's dark obsidian palette (`#090908` / `#121211` / `#f54e00`), connected to both [`src/pages/login.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/login.astro) and [`src/pages/register.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/register.astro).
  - **Left Brand Panel**: Dual-tone monospaced `ZIPHRO` ASCII block logo (`ASCII_LOGO_LINES`), geometric cipher back-to-home link, plain-English brand overview, 3-item summary list, and WebGL2 [`GradientASCII`](file:///c:/Users/javal/Videos/TaskAir/src/components/GradientASCII.jsx) backdrop (automatically falling back to lightweight dot-matrix/radial gradient styling on `< 768px` mobile viewports and `prefers-reduced-motion`).
  - **Right Auth Card**: Centered hairline card with zero-reload **Sign In / Create Account** switching (`history.replaceState` syncing `/login` ↔ `/register` while keeping `?redirect=` and `?error=` query parameters), live validation, accessible show/hide password toggles, Sign-Up password strength indicator, and confirm-password matching.
  - **Option A Plain-English Password Recovery Disclosure**: Added an inline *"Forgot password?"* help card in Sign-In mode explaining clearly without jargon why Ziphro cannot email reset links and pointing to saved passwords, other signed-in devices, or starting a fresh account.
  - **Security & Auth Preservation**: Preserves `deriveAccountKeys` v2 + legacy v1 upgrade login, non-extractable RAM [`setVaultSession`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts), [`clearVaultSession`](file:///c:/Users/javal/Videos/TaskAir/src/lib/vaultSession.ts), Astro `<ClientRouter />` `navigate()`, `onAuthStateChange` cleanup, and zero `innerHTML` / zero `sessionStorage` password writes.
  - **Shared Auth Helpers & Tests ([`src/lib/authHelpers.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/authHelpers.ts), [`tests/auth-ui.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/auth-ui.test.ts))**: Extracted [`getSafeRedirectPath`](file:///c:/Users/javal/Videos/TaskAir/src/lib/authHelpers.ts#L5-L12), [`isValidEmailFormat`](file:///c:/Users/javal/Videos/TaskAir/src/lib/authHelpers.ts#L17-L19), and [`evaluatePasswordStrength`](file:///c:/Users/javal/Videos/TaskAir/src/lib/authHelpers.ts#L30-L47) with dedicated unit tests blocking protocol-relative/backslash/scheme open redirects.
- **Verification**:
  - `npm test`: **56 / 56 tests PASSED** across 10 test files (including `tests/auth-ui.test.ts`).
  - `npm run build`: Astro Vercel production build **Complete!** (`21.89s`, 0 errors).
  - Live headless Chromium inspection on `http://127.0.0.1:4322` verified desktop (`1440x900`), tablet (`820x1024`), and mobile (`390x844`) responsive rendering (`scrollWidth === clientWidth`, `mainCount: 1`), WebGL ASCII backdrop (`canvasCount: 1` on desktop, `0` on mobile), interactive password toggles, Option A disclosure card, validation feedback, `?redirect=` + `?error_description=` preservation, and `0` console/page/network errors.

### 16. Scripted Brand-Colored ASCII Logo Assets & Site-Wide Unification (November 2026)
- **Deterministic ASCII Logo Generator ([`scripts/generate-ascii-logo.py`](file:///c:/Users/javal/Videos/TaskAir/scripts/generate-ascii-logo.py))**:
  - Built a 4× supersampled Python Pillow geometric renderer (`python scripts/generate-ascii-logo.py`, exposed via `npm run logo:generate` in [`package.json`](file:///c:/Users/javal/Videos/TaskAir/package.json#L23)) modeling the exact 44×6 ANSI Shadow `ZIPHRO` ASCII block structure from the reference logo and converting it into Ziphro's brand palette (`#F5F4EF` / `#9E9C93` for `ZIPH` and `#F54E00` / `#FF945C` for `RO`).
  - Generated transparent high-DPI [`public/logo.png`](file:///c:/Users/javal/Videos/TaskAir/public/logo.png) (`1072×336`, RGBA), matching geometric SVG [`public/logo.svg`](file:///c:/Users/javal/Videos/TaskAir/public/logo.svg), and social preview card [`public/logo-og.png`](file:///c:/Users/javal/Videos/TaskAir/public/logo-og.png) (`1200×630`).
- **Site-Wide Brand Adoption**:
  - Updated [`src/components/ZiphroLogo.astro`](file:///c:/Users/javal/Videos/TaskAir/src/components/ZiphroLogo.astro) (`sm`/`md`/`lg` sizes) to render `/logo.png` cleanly across [`src/pages/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/index.astro), [`src/layouts/Dashboard.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Dashboard.astro), and [`src/layouts/DocsLayout.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/DocsLayout.astro).
  - Replaced legacy `TaskAir ✦` text logos in [`src/pages/demo.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/demo.astro), [`src/pages/cli-auth.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/cli-auth.astro), and [`src/pages/onboarding/index.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/onboarding/index.astro) with `<ZiphroLogo />`.
  - Updated [`src/components/AuthSplitExperience.tsx`](file:///c:/Users/javal/Videos/TaskAir/src/components/AuthSplitExperience.tsx) & [`src/styles/auth.css`](file:///c:/Users/javal/Videos/TaskAir/src/styles/auth.css) to display `/logo.png` in the left panel showcase and wired `<meta property="og:image" content="/logo-og.png" />` in [`src/layouts/Base.astro`](file:///c:/Users/javal/Videos/TaskAir/src/layouts/Base.astro#L104).
- **Verification**:
  - `npm test`: **56 / 56 tests PASSED** across 10 test files.
  - `npm run build`: Astro Vercel production build **Complete!** (`12.19s`, 0 errors).
  - Live headless Chromium check (`http://127.0.0.1:4322`) verified rendered `/logo.png` (`naturalWidth: 1072`) across `/`, `/login` (desktop `1440×900` and mobile `390×844`), and `/demo` (`demoHasTaskAir: false`, `consoleErrors: []`, `pageErrors: []`).

### 17. v2.0.0-preview.1 / v2.0.0-preview.2 Standalone Release Packaging, Security Audit & Deploy (November 2026)
- **Workspace Version Alignment (`2.0.0-preview.1` -> `2.0.0-preview.2` CLI)**:
  - Initial `2.0.0-preview.1` aligned versions across root [`package.json`](file:///c:/Users/javal/Videos/TaskAir/package.json), [`@ziphro/types`](file:///c:/Users/javal/Videos/TaskAir/packages/types/package.json), [`@ziphro/crypto`](file:///c:/Users/javal/Videos/TaskAir/packages/crypto/package.json), [`@ziphro/crdt`](file:///c:/Users/javal/Videos/TaskAir/packages/crdt/package.json), [`ziphro-cli`](file:///c:/Users/javal/Videos/TaskAir/cli/package.json), [`ziphro-mcp`](file:///c:/Users/javal/Videos/TaskAir/mcp-server/package.json), [`cli/src/lib/version.ts`](file:///c:/Users/javal/Videos/TaskAir/cli/src/lib/version.ts), [`cli/src/lib/api.ts`](file:///c:/Users/javal/Videos/TaskAir/cli/src/lib/api.ts) (`User-Agent` reads `CLI_VERSION`), [`mcp-server/src/index.ts`](file:///c:/Users/javal/Videos/TaskAir/mcp-server/src/index.ts#L558), [`cli/scripts/postinstall.js`](file:///c:/Users/javal/Videos/TaskAir/cli/scripts/postinstall.js), [`mcp-server/scripts/postinstall.js`](file:///c:/Users/javal/Videos/TaskAir/mcp-server/scripts/postinstall.js), and [`src/pages/changelog.astro`](file:///c:/Users/javal/Videos/TaskAir/src/pages/changelog.astro).
- **Standalone Bundled CLI & Zero-Dependency MCP Packages**:
  - Moved `@ziphro/types`, `@ziphro/crypto`, and `@ziphro/crdt` from runtime `dependencies` into `devDependencies` in both [`cli/package.json`](file:///c:/Users/javal/Videos/TaskAir/cli/package.json) and [`mcp-server/package.json`](file:///c:/Users/javal/Videos/TaskAir/mcp-server/package.json) (since `tsup` bundles them via `noExternal`), eliminating the `@ziphro/*` npm scope requirement (`E404 Scope not found`).
  - Added `@modelcontextprotocol/sdk` to `noExternal` in [`mcp-server/tsup.config.ts`](file:///c:/Users/javal/Videos/TaskAir/mcp-server/tsup.config.ts) and moved it to `devDependencies` in [`mcp-server/package.json`](file:///c:/Users/javal/Videos/TaskAir/mcp-server/package.json), giving `ziphro-mcp` **zero runtime dependencies** and **0 npm audit vulnerabilities**.
  - **CLI `uuid` -> `node:crypto` `randomUUID` (`2.0.0-preview.2`)**: Replaced `uuid@10.0.0` + `@types/uuid` in [`cli/src/lib/storage.ts`](file:///c:/Users/javal/Videos/TaskAir/cli/src/lib/storage.ts), [`cli/src/components/InteractiveDashboard.tsx`](file:///c:/Users/javal/Videos/TaskAir/cli/src/components/InteractiveDashboard.tsx), [`cli/src/commands/add.tsx`](file:///c:/Users/javal/Videos/TaskAir/cli/src/commands/add.tsx), and [`cli/package.json`](file:///c:/Users/javal/Videos/TaskAir/cli/package.json) with Node built-in `randomUUID` from `node:crypto`, eliminating the `uuid@10` deprecation warning and bringing `ziphro-cli` to **0 npm audit vulnerabilities**.
  - Added `tsconfig.json`, `README.md`, `publishConfig`, compiled `dist/` `exports`, `toBufferSource()` + symmetric `legacyDecrypt(..., meta?)` in [`packages/crypto/src/web.ts`](file:///c:/Users/javal/Videos/TaskAir/packages/crypto/src/web.ts), `--clean` `tsup` builds, and root `prebuild`/`pretest` -> `npm run build:packages`.
- **Prerelease SemVer Upgrade & Branding Scripts**:
  - Extracted SemVer 2.0.0 prerelease-aware [`isOutdated`](file:///c:/Users/javal/Videos/TaskAir/cli/src/lib/version.ts#L28-L59) into [`cli/src/lib/version.ts`](file:///c:/Users/javal/Videos/TaskAir/cli/src/lib/version.ts), updated [`cli/src/commands/upgrade.tsx`](file:///c:/Users/javal/Videos/TaskAir/cli/src/commands/upgrade.tsx) to resolve `preview`/`latest` dist-tags, and added [`tests/semver-upgrade.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/semver-upgrade.test.ts).
- **Verification**:
  - `npm run build:all`, `npm run lint --workspace=ziphro-cli`, `npm run lint --workspace=ziphro-mcp`: all **PASSED** (`ziphro-cli@2.0.0-preview.2` `148.94 KB`, `ziphro-mcp@2.0.0-preview.1` `778.98 KB`).
  - `npm test`: **59 / 59 tests PASSED** across 11 test files.
  - Standalone isolated tarball installs verified `ziphro.cmd --version` -> `2.0.0-preview.2` with **0 deprecation warnings** and **0 vulnerabilities**, alongside `ziphro-mcp@2.0.0-preview.1` (`added 1 package`, 0 runtime deps, 0 vulnerabilities).
  - Live `main` pushed to GitHub (`AJAYMYTH/Ziphro.git`) and auto-deployed to Vercel Production (`https://api-ziphro.vercel.app`); `ziphro-cli@2.0.0-preview.2` ready to publish to npm (`--tag preview`) and promote to `latest`.

### 18. Device Token (`zp_live_`) Backend Database Client Fix (November 2026)
- **Root Cause Found During Live MCP E2E Testing**:
  - `ziphro-mcp@2.0.0-preview.1` using authorized credentials (`~/.ziphro/mcp.json`) failed against `https://api-ziphro.vercel.app/api/v1/tasks` with `400 STORAGE_ERROR: Expected 3 parts in JWT; got 1`, because [`getDatabaseClient`](file:///c:/Users/javal/Videos/TaskAir/src/lib/supabase.ts#L92-L98) only routed `tok_` tokens (not Ziphro's new `zp_live_` tokens generated by [`src/pages/auth/device.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/device.ts)) to `getServiceRoleClient()`, forwarding opaque `zp_live_` tokens to PostgREST instead.
  - Additionally updated [`src/pages/auth/me.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/auth/me.ts) to fall back to [`authenticateRequest`](file:///c:/Users/javal/Videos/TaskAir/src/lib/auth.ts#L15) when `supabase.auth.getUser()` rejects a `zp_live_` / `tok_` device token.
- **Sync Device FK & `file_id` Resolution (`resolveSyncDeviceId`)**:
  - Extracted shared [`resolveSyncDeviceId`](file:///c:/Users/javal/Videos/TaskAir/src/lib/syncLogs.ts#L172) in [`src/lib/syncLogs.ts`](file:///c:/Users/javal/Videos/TaskAir/src/lib/syncLogs.ts) and wired it into both [`src/pages/api/v1/tasks.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/api/v1/tasks.ts) and [`src/pages/sync/upload.ts`](file:///c:/Users/javal/Videos/TaskAir/src/pages/sync/upload.ts), preventing `500 DATABASE_ERROR` when callers send `'web'`, `'mcp'`, or a deleted/revoked device UUID (`sync_logs_device_id_fkey`), and replaced the broken `driveService.isConfigured()` check in `src/pages/api/v1/tasks.ts` with `driveService.uploadTaskBundle(...)` + fallback `file_id`.
- **Verification**:
  - Added regression tests in [`tests/api-v2.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/api-v2.test.ts) and [`tests/sync-logs.test.ts`](file:///c:/Users/javal/Videos/TaskAir/tests/sync-logs.test.ts): **61 / 61 tests PASSED** across 11 test files, and `npm run build` (**Astro Vercel**) completed cleanly (`12.25s`).
