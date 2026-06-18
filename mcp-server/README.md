# taskair-mcp 🪐

> Model Context Protocol (MCP) server for TaskAir: a space-themed, privacy-first task manager with client-side end-to-end encryption.

This MCP server allows AI agents (like Claude Desktop, Cursor, Windsurf, Cline, etc.) to securely read, update, complete, and analyze your tasks.

---

## 🛠️ Installation

Run directly via `npx`:
```bash
npx -y taskair-mcp
```

Or install globally:
```bash
npm install -g taskair-mcp
```

---

## ⚙️ Configuration

To connect this server, configure your MCP client with the following environment variables:

1. **`TASKAIR_TOKEN`**: Generate this from the **AI Agent Integration** page on the TaskAir website.
2. **`TASKAIR_API`**: The URL of your web application (e.g., `https://task-air.vercel.app`).
3. **`TASKAIR_PASSWORD`**: Your **Master Password** (required for client-side zero-knowledge decryption/encryption of task data).

### Example: Claude Desktop Configuration

Add this to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "taskair": {
      "command": "npx",
      "args": ["-y", "taskair-mcp"],
      "env": {
        "TASKAIR_TOKEN": "your-mcp-token",
        "TASKAIR_API": "https://task-air.vercel.app",
        "TASKAIR_PASSWORD": "your-master-password"
      }
    }
  }
}
```

---

## 🔑 Available Tools

* **`list_tasks`**: List user tasks with optional status (`pending`, `in_progress`, `completed`), priority (`low`, `medium`, `high`), and tag filters.
* **`add_task`**: Create a new task with description, priority, due date, and tags.
* **`complete_task`**: Mark a task as completed with an optional note.
* **`get_task_stats`**: Get aggregated task completion metrics and dashboard data.
* **`suggest_priorities`**: Ranks active/pending tasks by priority and urgency.

---

## 📄 License

MIT License.
