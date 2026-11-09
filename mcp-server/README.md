# taskair-mcp 🪐

> Model Context Protocol (MCP) server for TaskAir: a privacy-first task manager with client-side end-to-end zero-knowledge encryption.

This MCP server allows AI agents (like Claude Desktop, Cursor, Windsurf, Cline, etc.) to securely read, update, complete, and analyze your tasks without exposing master passwords or sensitive credentials.

---

## 🚀 Quick Setup (Browser Pairing)

Authorize your AI agent in one click:
```bash
npx -y taskair-mcp auth
```

This starts a local handshake receiver and opens your browser to authorize the agent. An isolated zero-knowledge API Secret (`ts_live_...`) is derived and saved to `~/.taskair/mcp.json`. Master passwords are **never** required, requested, or stored.

---

## 🛠️ Running the Server

Run directly via `npx` (uses `~/.taskair/mcp.json` automatically):
```bash
npx -y taskair-mcp
```

Or install globally:
```bash
npm install -g taskair-mcp
taskair-mcp
```

---

## ⚙️ Client Configuration

### Claude Desktop
Add this to your `claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "taskair": {
      "command": "npx",
      "args": ["-y", "taskair-mcp"]
    }
  }
}
```

Or specify environment variables explicitly:
```json
{
  "mcpServers": {
    "taskair": {
      "command": "npx",
      "args": ["-y", "taskair-mcp"],
      "env": {
        "TASKAIR_API_KEY": "ta_live_<your-api-key>",
        "TASKAIR_API_SECRET": "ts_live_<your-api-secret>",
        "TASKAIR_API": "https://api-taskair.vercel.app"
      }
    }
  }
}
```

### Cursor IDE
1. Open Cursor Settings -> Features -> MCP.
2. Click **+ Add New MCP Server**.
3. Command: `npx -y taskair-mcp` (zero-config after `taskair-mcp auth`).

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
