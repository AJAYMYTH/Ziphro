# Ziphro ✦

```
███████╗██╗██████╗ ██╗  ██╗██████╗  ██████╗ 
╚══███╔╝██║██╔══██╗██║  ██║██╔══██╗██╔═══██╗
  ███╔╝ ██║██████╔╝███████║██████╔╝██║   ██║
 ███╔╝  ██║██╔═══╝ ██╔══██║██╔══██╗██║   ██║
███████╗██║██║     ██║  ██║██║  ██║╚██████╔╝
╚══════╝╚═╝╚═╝     ╚═╝  ╚═╝╚═╝  ╚═╝ ╚═════╝ 
  ✦ ZERO-KNOWLEDGE E2EE · CRDT · MCP · CLI · WEB ✦
```

> **Ziphro** is a developer-focused, privacy-first task management ecosystem. It combines an interactive terminal command deck, a modern web dashboard, and AI agent integration via the Model Context Protocol (MCP) — all synchronized through a zero-knowledge, end-to-end encrypted cryptographic vault.

---

## ⚡ Core Features

- 🔒 **Zero-Knowledge Cryptographic Vault**: Tasks are encrypted client-side using **AES-256-GCM** with **PBKDF2 (600,000 iterations) + HKDF** dual-key derivation. Plaintext never leaves your machine.
- 🔄 **Deterministic CRDT Synchronization**: Element-Wise Last-Write-Wins (LWW-Element-Set) sync engine with per-device vector clocks. Merge tasks smoothly across devices without data loss or overwrites.
- 💻 **Interactive CLI (v2.0.0)**: Built with Ink and Commander, featuring an interactive keyboard-driven TUI, mathematically responsive monospaced tables, and developer-focused executive styling.
- 🌐 **Modern Web Dashboard**: Clean Astro + React 19 interface with Kanban boards, productivity analytics, and client-side decryption on launch.
- 🤖 **Model Context Protocol (MCP)**: Native stdio-based MCP server allowing AI assistants (Claude, Cursor, Antigravity) to read and mutate tasks safely.

---

## 🏗️ Architecture

```
┌─────────────────┐       ┌─────────────────┐       ┌─────────────────┐
│   Ziphro CLI   │       │  Web Dashboard  │       │   AI Agent MCP  │
│    (Ink TUI)    │       │ (Astro + React) │       │ (Claude/Cursor) │
└────────┬────────┘       └────────┬────────┘       └────────┬────────┘
         │                         │                         │
         ▼                         ▼                         ▼
   [@ziphro/crypto: Client-Side PBKDF2/HKDF + AES-256-GCM Encryption]
   [@ziphro/crdt:   Deterministic Vector Clocks & LWW-Element-Set Merge]
                                   │
                                   ▼
                   [ Encrypted Ciphertext + AAD ]
                                   │
                                   ▼
                 [ Cloud Sync Vault / Supabase DB ]
               (Zero Knowledge: Raw Ciphertext Only)
```

---

## 🚀 Quickstart

### Prerequisites
- **Node.js** >= 22.12.0
- **npm** >= 10.0.0

### 1. Environment Setup

Create a `.env` file in the project root with your credentials:

```ini
# Supabase Configuration
PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
PUBLIC_SUPABASE_ANON_KEY=your-public-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Optional: Upstash Redis (Rate Limiting)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

> ⚠️ **Security Notice**: Never commit real API keys, passwords, or service role secrets to version control.

### 2. Run Web Dashboard

```bash
# Install workspace dependencies
npm install

# Start Astro development server
npm run dev
# -> Served at http://localhost:4321
```

### 3. Run Ziphro CLI (v2.0.0)

Run locally from the workspace:
```bash
# Launch interactive TUI Dashboard
npm run cli -- dashboard

# Or run individual commands
npm run cli -- list
npm run cli -- add "Ship v2.0 release" --priority high
npm run cli -- whoami
```

Or install globally:
```bash
npm install -g ziphro-cli
ziphro dashboard
```

---

## ⌨️ CLI Command Reference (v2.0.0)

| Command | Alias | Description | Example |
| :--- | :--- | :--- | :--- |
| `ziphro` / `ziphro dashboard` | `dash`, `tui` | Open interactive keyboard-driven TUI command deck | `ziphro dashboard` |
| `ziphro list` | `-l` | List local tasks in responsive monospaced table | `ziphro list -s pending -p high` |
| `ziphro add <desc>` | `-a` | Create an encrypted task | `ziphro add "Implement auth" -p high` |
| `ziphro done <id>` | `-d` | Mark task as completed | `ziphro done 1a2b --note "Shipped"` |
| `ziphro edit <id>` | `-e` | Update task priority, tags, or description | `ziphro edit 1a2b -p low -t "docs"` |
| `ziphro remove <id>` | `-r` | Delete a task from local vault | `ziphro remove 1a2b` |
| `ziphro sync` | - | Run cryptographic CRDT sync with cloud | `ziphro sync --password <pwd>` |
| `ziphro stats` | - | Display task distribution and completion analytics | `ziphro stats` |
| `ziphro whoami` | - | Display current authenticated user & encryption status | `ziphro whoami` |
| `ziphro login` | - | Authenticate via zero-knowledge key derivation | `ziphro login` |
| `ziphro logout` | - | Clear local tokens and end session | `ziphro logout` |

---

## 🤖 Model Context Protocol (MCP) Setup

Connect Ziphro to Claude Desktop, Cursor, or any MCP-compatible AI agent with zero password exposure:

### 1. Browser-Based Pairing (Recommended)
Run the one-line authorization command in your terminal:
```bash
npx -y ziphro-mcp auth
```
This opens your browser to authorize your AI agent, deriving an isolated zero-knowledge API Secret (`zs_live_...`) and provisioning an API Key (`zp_live_...`). Credentials are saved to `~/.ziphro/mcp.json`. Master passwords are **never** requested or stored by the MCP server.

### 2. Client Configuration (Claude Desktop, Cursor, Windsurf, Cline)
Once authorized via browser pairing, use zero-config in your `claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "ziphro": {
      "command": "npx",
      "args": ["-y", "ziphro-mcp"]
    }
  }
}
```

Or specify isolated API Key and Secret environment variables explicitly:
```json
{
  "mcpServers": {
    "ziphro": {
      "command": "npx",
      "args": ["-y", "ziphro-mcp"],
      "env": {
        "ZIPHRO_API_KEY": "zp_live_<your-api-key>",
        "ZIPHRO_API_SECRET": "zs_live_<your-api-secret>",
        "ZIPHRO_API": "https://api-ziphro.vercel.app"
      }
    }
  }
}
```

---

## 🧪 Testing

```bash
# Run automated Vitest test suite
npm test
```

---

## 📄 License

MIT © [AJAYMYTH](https://github.com/AJAYMYTH)
