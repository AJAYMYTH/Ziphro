# TaskAir ✦

> Space-themed, E2E encrypted task management ecosystem — CLI + Web Dashboard + MCP Server.

TaskAir allows you to manage your tasks with **zero-knowledge E2E encryption** using AES-256-GCM. Task data is encrypted client-side using a key derived from your Master Password, meaning no server (including Supabase) ever sees your task contents.

---

## 🚀 Setup & Installation

### 1. Supabase Database Setup

Set up a free project on [Supabase](https://supabase.com). Open your Supabase project's **SQL Editor** and execute the following SQL script to create the necessary tables, policies, and triggers:

```sql
-- Profiles table (extends auth.users)
CREATE TABLE public.profiles (
  id              UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  display_name    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Devices table for CLI/Web/MCP sync clients
CREATE TABLE public.devices (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_name     TEXT NOT NULL,
  platform        TEXT NOT NULL CHECK (platform IN ('cli', 'web', 'mcp')),
  sync_token      TEXT NOT NULL UNIQUE,
  last_sync_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sync Logs table storing E2E encrypted task bundles
CREATE TABLE public.sync_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id       UUID NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  file_id         TEXT NOT NULL DEFAULT 'supabase',
  checksum        TEXT NOT NULL,
  task_count      INTEGER DEFAULT 0,
  encrypted_blob  JSONB NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX devices_user_id_idx ON public.devices (user_id);
CREATE INDEX sync_logs_user_id_idx ON public.sync_logs (user_id);
CREATE INDEX sync_logs_updated_at_idx ON public.sync_logs (updated_at DESC);

-- Unique constraint: one sync record per user
CREATE UNIQUE INDEX sync_logs_user_unique ON public.sync_logs (user_id);

-- Enable Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "profiles_own" ON public.profiles FOR ALL USING (auth.uid() = id);
CREATE POLICY "devices_own" ON public.devices FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "sync_logs_own" ON public.sync_logs FOR ALL USING (auth.uid() = user_id);

-- Auto-create profile trigger on registration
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

### 2. Environment Variables Setup

Create a `.env` file at the root of the project (copying `.env.example`) and fill in your Supabase credentials:

```ini
PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

### 3. Run Web Dashboard & API Server

```bash
# Install dependencies
npm install

# Run the dev server
npm run dev
# -> http://localhost:4321/
```

The Web Dashboard will start, and the API routes for CLI/MCP synchronization will be served at `http://localhost:4321/auth/*` and `http://localhost:4321/sync/*`.

---

## ⌨️ CLI Usage

### Install and Build CLI

```bash
cd cli
npm install
npm run build
```

### Configure & Authenticate CLI

Point the CLI to your running Astro server and authenticate securely via your web browser:

```bash
# Run config command
npm run dev -- config
```

- **API URL**: Enter `http://localhost:3001` (or your production website URL)
- **Authentication**: A browser window will open automatically. Log in (or enter your master password if already logged in) to authenticate the CLI.

### Check Session Status

```bash
# Check status
npm run dev -- whoami
```

### CLI Commands

```bash
# Add tasks
npm run dev -- add "Build TaskAir MCP server" --priority high --tags "mcp,work"

# List tasks
npm run dev -- list
npm run dev -- list --status pending --priority high

# Mark task as completed
npm run dev -- done <task-id-prefix> --note "Done!"

# View local stats
npm run dev -- stats

# Sync local tasks with the Supabase Cloud
npm run dev -- sync --password <your-master-password>
```

---

## 🤖 Model Context Protocol (MCP) Server

The MCP server allows AI assistants (like Claude Desktop or Cursor) to read and manage your tasks using the E2E encrypted database sync.

### Build the MCP Server

```bash
cd mcp-server
npm install
npm run build
```

### Configure Claude Desktop

Generate an **Authentication Token** from the `/mcp` page of your web dashboard, then add the following configuration to your `claude_desktop_config.json` file (found in `%APPDATA%\Claude\claude_desktop_config.json` on Windows or `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS):

```json
{
  "mcpServers": {
    "taskair": {
      "command": "node",
      "args": ["/path/to/TaskAIR/mcp-server/dist/index.js"],
      "env": {
        "TASKAIR_TOKEN": "your-generated-mcp-token",
        "TASKAIR_API": "http://localhost:4321",
        "TASKAIR_PASSWORD": "your-master-password"
      }
    }
  }
}
```

*Note: The `TASKAIR_PASSWORD` is used locally by the MCP server process in memory to decrypt/encrypt your tasks before syncing. It never leaves your machine.*

---

## 📦 Publish to npm

Both the CLI and MCP Server are prepared and ready to be published to the npm registry.

### 1. Publish CLI

```bash
cd cli
# Compile TypeScript to ES module
npm run build

# Login to your npm account (if not done)
npm login

# Publish package globally
npm publish --access public
```

Once published, users can install it globally via `npm install -g taskair-cli` and run `taskair` directly from their terminal!

### 2. Publish MCP Server

```bash
cd mcp-server
# Compile TypeScript to ES module
npm run build

# Publish package globally
npm publish --access public
```

Once published, users can load the MCP server in Claude Desktop config via `npx`:

```json
{
  "mcpServers": {
    "taskair": {
      "command": "npx",
      "args": ["-y", "taskair-mcp"],
      "env": {
        "TASKAIR_TOKEN": "your-generated-mcp-token",
        "TASKAIR_API": "http://localhost:4321",
        "TASKAIR_PASSWORD": "your-master-password"
      }
    }
  }
}
```
