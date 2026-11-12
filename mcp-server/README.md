# ziphro-mcp 🪐

> Model Context Protocol (MCP) server for Ziphro: a privacy-first task manager with client-side end-to-end zero-knowledge encryption.

This MCP server allows AI agents (like Claude Desktop, Cursor, Windsurf, Cline, etc.) to securely read, update, complete, and analyze your tasks without exposing master passwords or sensitive credentials.

---

## 🚀 Quick Setup (Browser Pairing)

Authorize your AI agent in one click:
```bash
npx -y ziphro-mcp auth
```

This starts a local handshake receiver and opens your browser to authorize the agent. An isolated zero-knowledge API Secret (`zs_live_...`) is derived and saved to `~/.ziphro/mcp.json`. Master passwords are **never** required, requested, or stored.

---

## 🛠️ Running the Server

Run directly via `npx` (uses `~/.ziphro/mcp.json` automatically):
```bash
npx -y ziphro-mcp
```

Or install globally:
```bash
npm install -g ziphro-mcp
ziphro-mcp
```

---

## ⚙️ Client Configuration

### Claude Desktop
Add this to your `claude_desktop_config.json`:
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

Or specify environment variables explicitly:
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

### Cursor IDE
1. Open Cursor Settings -> Features -> MCP.
2. Click **+ Add New MCP Server**.
3. Command: `npx -y ziphro-mcp` (zero-config after `ziphro-mcp auth`).

---

## 🔑 Available Tools

* **`list_tasks`**: List user tasks with optional status (`pending`, `in_progress`, `completed`), priority (`low`, `medium`, `high`), and tag filters.
* **`add_task`**: Create a new task with description, priority, due date, and tags.
* **`complete_task`**: Mark a task as completed with an optional note.
* **`get_task_stats`**: Get aggregated task completion metrics and dashboard data.
* **`suggest_priorities`**: Ranks active/pending tasks by priority and urgency.
* **`search_tasks`**: Full-text search tasks by keyword, tag, or due date range.
* **`update_task`**: Update description, priority, status, tags, or due date.
* **`bulk_complete`**: Mark multiple tasks as completed in a single action.
* **`get_overdue`**: Retrieve all overdue tasks past their deadlines.

---

## 📄 License

MIT License.
