#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { encrypt, decrypt, checksum, type EncryptedBlob } from './crypto.js';
import crypto from 'crypto';

// ─── Interfaces ──────────────────────────────────────────────────────────────

export type Priority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export interface Task {
  id: string;
  description: string;
  priority: Priority;
  status: TaskStatus;
  tags: string[];
  due_date?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string;
  completion_note?: string;
  device_id: string;
  vector_clock: Record<string, number>;
}

export interface TaskBundle {
  tasks: Task[];
  schema_version: '1';
  exported_at: string;
}

// ─── Configuration ───────────────────────────────────────────────────────────

let token = process.env.TASKAIR_TOKEN || '';
let password = process.env.TASKAIR_PASSWORD || '';
let api = process.env.TASKAIR_API || 'https://api.taskair.dev';

// Parse command line arguments (e.g., --token <val>, --password <val>, --api <val>)
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if ((arg === '--token' || arg === '-t') && process.argv[i + 1]) {
    token = process.argv[i + 1];
    i++;
  } else if ((arg === '--password' || arg === '-p') && process.argv[i + 1]) {
    password = process.argv[i + 1];
    i++;
  } else if ((arg === '--api' || arg === '-a') && process.argv[i + 1]) {
    api = process.argv[i + 1];
    i++;
  }
}

const TASKAIR_TOKEN = token;
const TASKAIR_PASSWORD = password;
const TASKAIR_API = api.replace(/\/$/, '');

if (!TASKAIR_TOKEN) {
  console.error('CRITICAL ERROR: TASKAIR_TOKEN is missing. Set TASKAIR_TOKEN env var or run with --token <token>.');
  process.exit(1);
}

if (!TASKAIR_PASSWORD) {
  console.error('CRITICAL ERROR: TASKAIR_PASSWORD is missing. Set TASKAIR_PASSWORD env var or run with --password <pwd>.');
  process.exit(1);
}

// ─── Sync Helper Functions ────────────────────────────────────────────────────

async function fetchTasks(): Promise<Task[]> {
  try {
    const res = await fetch(`${TASKAIR_API}/sync/download`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TASKAIR_TOKEN}`,
        'Content-Type': 'application/json'
      }
    });

    if (res.status === 404) {
      // New user, no sync record yet
      return [];
    }

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Sync download failed: ${res.status} ${text}`);
    }

    const json = await res.json() as any;
    if (!json.success || !json.data || !json.data.encrypted_blob) {
      return [];
    }

    const decrypted = decrypt(json.data.encrypted_blob, TASKAIR_PASSWORD!);
    const bundle = JSON.parse(decrypted) as TaskBundle;
    return bundle.tasks || [];
  } catch (err) {
    console.error('Error fetching tasks from cloud:', err);
    throw new McpError(ErrorCode.InternalError, `Could not retrieve task list: ${(err as Error).message}`);
  }
}

async function uploadTasks(tasks: Task[]): Promise<void> {
  try {
    const bundle: TaskBundle = {
      tasks,
      schema_version: '1',
      exported_at: new Date().toISOString()
    };

    const plaintext = JSON.stringify(bundle);
    const blobChecksum = checksum(plaintext);
    const blob = encrypt(plaintext, TASKAIR_PASSWORD!);

    const res = await fetch(`${TASKAIR_API}/sync/upload`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${TASKAIR_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        encrypted_blob: blob,
        checksum: blobChecksum,
        device_id: 'mcp'
      })
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Sync upload failed: ${res.status} ${text}`);
    }
  } catch (err) {
    console.error('Error uploading tasks to cloud:', err);
    throw new McpError(ErrorCode.InternalError, `Could not sync changes to cloud: ${(err as Error).message}`);
  }
}

// ─── MCP Server Initialization ───────────────────────────────────────────────

const server = new Server(
  {
    name: 'taskair-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// ─── Register Tools List ─────────────────────────────────────────────────────

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'list_tasks',
        description: 'List user tasks with optional status and priority filters. Returns decrypted task details.',
        inputSchema: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              enum: ['pending', 'in_progress', 'completed', 'all'],
              description: 'Filter tasks by status (default: all)',
            },
            priority: {
              type: 'string',
              enum: ['high', 'medium', 'low', 'all'],
              description: 'Filter tasks by priority level (default: all)',
            },
            tag: {
              type: 'string',
              description: 'Filter tasks by a specific tag',
            }
          },
        },
      },
      {
        name: 'add_task',
        description: 'Create a new task with description, priority, due date, and tags.',
        inputSchema: {
          type: 'object',
          required: ['description'],
          properties: {
            description: {
              type: 'string',
              description: 'What needs to be done',
            },
            priority: {
              type: 'string',
              enum: ['high', 'medium', 'low'],
              description: 'Task priority level (default: medium)',
            },
            due_date: {
              type: 'string',
              description: 'ISO 8601 due date string (optional)',
            },
            tags: {
              type: 'array',
              items: { type: 'string' },
              description: 'List of tags/labels for categorizing the task',
            }
          },
        },
      },
      {
        name: 'complete_task',
        description: 'Mark an active task as completed with an optional note.',
        inputSchema: {
          type: 'object',
          required: ['task_id'],
          properties: {
            task_id: {
              type: 'string',
              description: 'The UUID of the task to complete',
            },
            note: {
              type: 'string',
              description: 'Optional completion note',
            }
          },
        },
      },
      {
        name: 'get_task_stats',
        description: 'Get aggregated metrics and status breakdown of the task list.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'suggest_priorities',
        description: 'Rank and suggest high-priority or overdue tasks to focus on next.',
        inputSchema: {
          type: 'object',
          properties: {
            limit: {
              type: 'number',
              description: 'Maximum number of suggestions to return (default: 5)',
            }
          },
        },
      }
    ],
  };
});

// ─── Tool Call Handler ────────────────────────────────────────────────────────

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'list_tasks': {
        const filterStatus = args?.status as string || 'all';
        const filterPriority = args?.priority as string || 'all';
        const filterTag = args?.tag as string || '';

        const tasks = await fetchTasks();
        
        let filtered = tasks;
        if (filterStatus !== 'all') {
          filtered = filtered.filter(t => t.status === filterStatus);
        }
        if (filterPriority !== 'all') {
          filtered = filtered.filter(t => t.priority === filterPriority);
        }
        if (filterTag) {
          filtered = filtered.filter(t => t.tags.includes(filterTag));
        }

        if (filtered.length === 0) {
          return {
            content: [{ type: 'text', text: 'No matching tasks found.' }],
          };
        }

        const tableHeader = '| Status | Priority | Description | Due Date | Tags | Short ID |\n| :---: | :---: | :--- | :--- | :--- | :---: |';
        const rows = filtered.map(t => {
          const statusEmoji = t.status === 'completed' ? '✅' : t.status === 'in_progress' ? '⚡' : '⏳';
          const priorityEmoji = t.priority === 'high' ? '🔴 High' : t.priority === 'medium' ? '🟡 Medium' : '🟢 Low';
          const due = t.due_date ? new Date(t.due_date).toLocaleDateString() : '-';
          const tagsStr = t.tags.length > 0 ? t.tags.map(tag => `\`${tag}\``).join(', ') : '-';
          const shortId = `\`${t.id.substring(0, 8)}\``;
          return `| ${statusEmoji} | ${priorityEmoji} | ${t.description} | ${due} | ${tagsStr} | ${shortId} |`;
        }).join('\n');
        
        const formatted = `${tableHeader}\n${rows}`;

        return {
          content: [{ type: 'text', text: `### 🪐 Found ${filtered.length} task${filtered.length === 1 ? '' : 's'}:\n\n${formatted}` }],
        };
      }

      case 'add_task': {
        const description = args?.description as string;
        const priority = (args?.priority as Priority) || 'medium';
        const due_date = args?.due_date as string | undefined;
        const tags = (args?.tags as string[]) || [];

        if (!description) {
          throw new McpError(ErrorCode.InvalidParams, 'Description is required.');
        }

        const tasks = await fetchTasks();
        const newTask: Task = {
          id: crypto.randomUUID(),
          description,
          priority,
          status: 'pending',
          tags,
          due_date,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          device_id: 'mcp',
          vector_clock: { 'mcp': 1 }
        };

        const nextTasks = [...tasks, newTask];
        await uploadTasks(nextTasks);

        return {
          content: [{ type: 'text', text: `Successfully created task: "${newTask.description}" with ID: ${newTask.id}` }],
        };
      }

      case 'complete_task': {
        const taskId = args?.task_id as string;
        const note = args?.note as string | undefined;

        if (!taskId) {
          throw new McpError(ErrorCode.InvalidParams, 'Task ID is required.');
        }

        const tasks = await fetchTasks();
        let taskFound = false;

        const nextTasks = tasks.map(t => {
          if (t.id === taskId || t.id.startsWith(taskId)) {
            taskFound = true;
            return {
              ...t,
              status: 'completed' as TaskStatus,
              completed_at: new Date().toISOString(),
              completion_note: note,
              updated_at: new Date().toISOString()
            };
          }
          return t;
        });

        if (!taskFound) {
          return {
            content: [{ type: 'text', text: `Task with ID ${taskId} not found.` }],
            isError: true
          };
        }

        await uploadTasks(nextTasks);

        return {
          content: [{ type: 'text', text: `Task completed successfully.` }],
        };
      }

      case 'get_task_stats': {
        const tasks = await fetchTasks();
        const total = tasks.length;
        const completed = tasks.filter(t => t.status === 'completed').length;
        const pending = tasks.filter(t => t.status === 'pending').length;
        const inProgress = tasks.filter(t => t.status === 'in_progress').length;

        const high = tasks.filter(t => t.priority === 'high').length;
        const medium = tasks.filter(t => t.priority === 'medium').length;
        const low = tasks.filter(t => t.priority === 'low').length;

        const overdue = tasks.filter(t => t.due_date && t.status !== 'completed' && new Date(t.due_date) < new Date()).length;
        const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

        const responseText = [
          `✦ TaskAir Dashboard Metrics ✦`,
          `------------------------------`,
          `Total Tasks:     ${total}`,
          `Completed:       ${completed} (${completionRate}%)`,
          `In Progress:     ${inProgress}`,
          `Backlog/Pending: ${pending}`,
          `Overdue:         ${overdue}`,
          `------------------------------`,
          `Priority Breakdown:`,
          ` - High:   ${high}`,
          ` - Medium: ${medium}`,
          ` - Low:    ${low}`
        ].join('\n');

        return {
          content: [{ type: 'text', text: responseText }],
        };
      }

      case 'suggest_priorities': {
        const limit = (args?.limit as number) || 5;
        const tasks = await fetchTasks();
        
        // Filter out completed tasks
        const activeTasks = tasks.filter(t => t.status !== 'completed');

        // Sort by urgency: High first, then medium, then low. Overdue tasks are prioritised within priorities.
        const sorted = activeTasks.sort((a, b) => {
          // Check if overdue
          const aOverdue = a.due_date && new Date(a.due_date) < new Date();
          const bOverdue = b.due_date && new Date(b.due_date) < new Date();

          if (aOverdue && !bOverdue) return -1;
          if (!aOverdue && bOverdue) return 1;

          // Priority values
          const priorityWeights = { high: 3, medium: 2, low: 1 };
          const aWeight = priorityWeights[a.priority];
          const bWeight = priorityWeights[b.priority];

          if (aWeight !== bWeight) {
            return bWeight - aWeight; // Descending
          }

          // Fallback to updated_at
          return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
        });

        const suggestions = sorted.slice(0, limit);

        if (suggestions.length === 0) {
          return {
            content: [{ type: 'text', text: 'You have no active pending tasks!' }],
          };
        }

        const formatted = suggestions.map((t, idx) => {
          const priorityEmoji = t.priority === 'high' ? '🔴 High' : t.priority === 'medium' ? '🟡 Medium' : '🟢 Low';
          const due = t.due_date ? ` 📅 *Due: ${new Date(t.due_date).toLocaleDateString()}*` : '';
          const overdueMarker = t.due_date && new Date(t.due_date) < new Date() ? ' ⚠️ **[OVERDUE]**' : '';
          const shortId = `\`${t.id.substring(0, 8)}\``;
          return `${idx + 1}. **[${priorityEmoji}]** ${t.description}${due}${overdueMarker} *(ID: ${shortId})*`;
        }).join('\n');

        return {
          content: [{ type: 'text', text: `### 🚀 Suggested tasks to work on next:\n\n${formatted}` }],
        };
      }

      default:
        throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
    }
  } catch (err) {
    return {
      content: [{ type: 'text', text: `Error executing tool "${name}": ${(err as Error).message}` }],
      isError: true
    };
  }
});

// ─── Server Start ────────────────────────────────────────────────────────────

async function run() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('TaskAir MCP server running on stdio');
}

run().catch((err) => {
  console.error('Fatal error in MCP server:', err);
  process.exit(1);
});
