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
import crypto, { randomBytes, createDecipheriv, hkdfSync } from 'crypto';
import http, { type IncomingMessage, type ServerResponse } from 'http';
import { exec } from 'child_process';
import { homedir, hostname, userInfo } from 'os';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TASKAIR_DIR = path.join(homedir(), '.taskair');
const MCP_CONFIG_FILE = path.join(TASKAIR_DIR, 'mcp.json');
const CLI_CREDENTIALS_FILE = path.join(TASKAIR_DIR, 'credentials');
const SEED_FILE = path.join(TASKAIR_DIR, '.seed');

// Helper to load .env manually
function loadEnv() {
  const envPaths = [
    path.join(process.cwd(), '.env'),
    path.join(__dirname, '.env'),
    path.join(__dirname, '..', '.env'),
  ];
  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      try {
        const content = fs.readFileSync(envPath, 'utf8');
        for (const line of content.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const match = trimmed.match(/^([^=]+)=(.*)$/);
          if (match) {
            const key = match[1].trim();
            let val = match[2].trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
              val = val.substring(1, val.length - 1);
            }
            if (!process.env[key]) {
              process.env[key] = val;
            }
          }
        }
        break;
      } catch {
        // Ignored
      }
    }
  }
}
loadEnv();

// ─── Machine Key Decryption Helper (for ~/.taskair/credentials fallback) ─────

function getMachineKey(): Buffer | null {
  try {
    if (!fs.existsSync(SEED_FILE)) return null;
    const seed = fs.readFileSync(SEED_FILE);
    if (seed.length < 32) return null;
    const user = userInfo?.()?.username || 'user';
    const host = hostname() || 'local';
    const info = `taskair-vault-v2-${user}-${host}-${process.platform}`;
    return Buffer.from(hkdfSync('sha256', seed, Buffer.alloc(0), Buffer.from(info), 32));
  } catch {
    return null;
  }
}

function decryptSecret(value?: string): string | undefined {
  if (!value) return undefined;
  if (!value.startsWith('enc:v1:')) return value;
  try {
    const parts = value.split(':');
    if (parts.length !== 5) return undefined;
    const [, , ivHex, cipherHex, tagHex] = parts;
    const key = getMachineKey();
    if (!key) return undefined;

    const iv = Buffer.from(ivHex, 'hex');
    const ciphertext = Buffer.from(cipherHex, 'hex');
    const authTag = Buffer.from(tagHex, 'hex');

    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return undefined;
  }
}

function readCliCredentials(): { apiKey?: string; apiSecret?: string; apiUrl?: string } | null {
  try {
    if (!fs.existsSync(CLI_CREDENTIALS_FILE)) return null;
    const content = fs.readFileSync(CLI_CREDENTIALS_FILE, 'utf8');
    const ini: Record<string, string> = {};
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('[') || trimmed.startsWith(';')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      ini[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }

    const accessToken = decryptSecret(ini.access_token);
    const vaultKey = decryptSecret(ini.vault_key);
    const apiUrl = ini.api_url;

    if (accessToken && vaultKey) {
      return {
        apiKey: accessToken,
        apiSecret: vaultKey,
        apiUrl,
      };
    }
  } catch {
    // Ignore error
  }
  return null;
}

function readMcpConfigFile(): { apiKey?: string; apiSecret?: string; apiUrl?: string } | null {
  try {
    if (!fs.existsSync(MCP_CONFIG_FILE)) return null;
    const data = JSON.parse(fs.readFileSync(MCP_CONFIG_FILE, 'utf8'));
    return {
      apiKey: data.api_key || data.apiKey || data.token,
      apiSecret: data.api_secret || data.apiSecret || data.secret,
      apiUrl: data.api_url || data.apiUrl || data.api,
    };
  } catch {
    return null;
  }
}

function writeMcpConfigFile(data: { api_key: string; api_secret: string; api_url: string }): void {
  try {
    if (!fs.existsSync(TASKAIR_DIR)) {
      fs.mkdirSync(TASKAIR_DIR, { recursive: true, mode: 0o700 });
    }
    fs.writeFileSync(MCP_CONFIG_FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
  } catch (err) {
    console.error('Failed to write mcp config file:', err);
  }
}

// ─── Browser-Based Authentication Flow ────────────────────────────────────────

async function runBrowserAuth(apiUrl: string) {
  const DEFAULT_PORT = 3456;

  console.error('\n' + '='.repeat(68));
  console.error('  ✦ TaskAir MCP — Trusted AI Agent Authorization');
  console.error('='.repeat(68));
  console.error('Starting local handshake receiver...\n');

  const server = http.createServer((req: IncomingMessage, res: ServerResponse) => {
    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (parsedUrl.pathname === '/callback') {
      const handlePayload = (apiKey: string, apiSecret: string, resolvedApiUrl?: string) => {
        if (!apiKey || !apiSecret) {
          res.writeHead(400, { 'Content-Type': 'text/html' });
          res.end(`
            <html><body style="font-family:sans-serif;background:#0d1117;color:#ff6b6b;padding:40px;text-align:center;">
              <h2>Authorization Failed</h2>
              <p>Missing api_key or api_secret parameters.</p>
            </body></html>
          `);
          return;
        }

        const finalApiUrl = (resolvedApiUrl || apiUrl).replace(/\/$/, '');
        writeMcpConfigFile({
          api_key: apiKey,
          api_secret: apiSecret,
          api_url: finalApiUrl,
        });

        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="utf-8" />
            <title>TaskAir MCP — Authorized</title>
            <style>
              body {
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                background: #090a0f;
                color: #f1f5f9;
                display: flex;
                align-items: center;
                justify-content: center;
                height: 100vh;
                margin: 0;
              }
              .box {
                background: #11141c;
                border: 1px solid #1f2536;
                padding: 40px;
                border-radius: 14px;
                text-align: center;
                max-width: 440px;
                box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
              }
              .badge {
                display: inline-block;
                background: rgba(0, 223, 216, 0.1);
                color: #00dfd8;
                border: 1px solid rgba(0, 223, 216, 0.25);
                border-radius: 999px;
                padding: 4px 14px;
                font-size: 11px;
                font-weight: 700;
                letter-spacing: 0.08em;
                text-transform: uppercase;
                margin-bottom: 16px;
              }
              h1 { font-size: 20px; font-weight: 700; margin: 0 0 10px 0; color: #ffffff; }
              p { color: #94a3b8; font-size: 13px; line-height: 1.6; margin: 0 0 24px 0; }
              .btn {
                background: #00dfd8;
                color: #090a0f;
                border: none;
                padding: 10px 24px;
                border-radius: 8px;
                font-weight: 600;
                font-size: 13px;
                cursor: pointer;
              }
            </style>
          </head>
          <body>
            <div class="box">
              <div class="badge">E2E Zero-Knowledge Connected</div>
              <h1>Trusted AI Agent Authorized</h1>
              <p>TaskAir MCP has received your zero-knowledge API Key and Vault Secret. You can now close this browser tab and return to your terminal.</p>
              <button class="btn" onclick="window.close()">Close Window</button>
            </div>
          </body>
          </html>
        `);

        console.error('\n' + '✔'.repeat(3) + ' Successfully authorized AI agent!');
        console.error(`✔ Credentials saved securely to: ${MCP_CONFIG_FILE}`);
        console.error(`✔ API Key: ${apiKey.slice(0, 16)}...`);
        console.error('✔ You can now run TaskAir MCP in Claude Desktop, Cursor, or CLI without passwords!\n');

        setTimeout(() => {
          server.close();
          process.exit(0);
        }, 800);
      };

      if (req.method === 'POST') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try {
            const json = JSON.parse(body);
            handlePayload(json.api_key || json.apiKey, json.api_secret || json.apiSecret, json.api_url || json.apiUrl);
          } catch {
            res.writeHead(400);
            res.end();
          }
        });
      } else {
        const apiKey = parsedUrl.searchParams.get('api_key') || parsedUrl.searchParams.get('apiKey') || '';
        const apiSecret = parsedUrl.searchParams.get('api_secret') || parsedUrl.searchParams.get('apiSecret') || '';
        const resApiUrl = parsedUrl.searchParams.get('api_url') || parsedUrl.searchParams.get('apiUrl') || '';
        handlePayload(apiKey, apiSecret, resApiUrl);
      }
      return;
    }

    res.writeHead(404);
    res.end();
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      // Retry on random available port
      server.listen(0, '127.0.0.1');
    } else {
      console.error('Handshake server error:', err);
      process.exit(1);
    }
  });

  server.listen(DEFAULT_PORT, '127.0.0.1', () => {
    const addr = server.address() as any;
    const port = addr.port;
    const authUrl = `${apiUrl.replace(/\/$/, '')}/mcp/authorize?port=${port}&client=TaskAir%20MCP`;

    console.error(`1. Opening your browser to authorize your AI agent:`);
    console.error(`   👉  ${authUrl}\n`);
    console.error(`2. If your browser did not open automatically, copy and open the link above.`);
    console.error(`3. Waiting for browser authorization... (Press Ctrl+C to cancel)\n`);

    // Open browser automatically
    const startCmd =
      process.platform === 'win32'
        ? `start "" "${authUrl}"`
        : process.platform === 'darwin'
        ? `open "${authUrl}"`
        : `xdg-open "${authUrl}"`;

    exec(startCmd, () => {});
  });

  // Timeout after 5 minutes
  setTimeout(() => {
    console.error('\n✖ Authorization timed out after 5 minutes.');
    server.close();
    process.exit(1);
  }, 5 * 60 * 1000);
}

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
  schema_version: '1' | '2';
  exported_at: string;
}

// ─── CLI / Environment / Config Resolution ────────────────────────────────────

let cliApiKey = '';
let cliApiSecret = '';
let cliApiUrl = '';
let isAuthCommand = false;

for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg === 'auth' || arg === '--auth' || arg === 'login' || arg === '--login') {
    isAuthCommand = true;
  } else if ((arg === '--api-key' || arg === '--token' || arg === '-t') && process.argv[i + 1]) {
    cliApiKey = process.argv[i + 1];
    i++;
  } else if ((arg === '--api-secret' || arg === '--secret' || arg === '-s' || arg === '--password') && process.argv[i + 1]) {
    cliApiSecret = process.argv[i + 1];
    i++;
  } else if ((arg === '--api' || arg === '--api-url' || arg === '-a') && process.argv[i + 1]) {
    cliApiUrl = process.argv[i + 1];
    i++;
  }
}

// 1. Resolve API URL
const DEFAULT_API_URL = 'https://api-taskair.vercel.app';
const TASKAIR_API = (
  cliApiUrl ||
  process.env.TASKAIR_API ||
  process.env.TASKAIR_API_URL ||
  readMcpConfigFile()?.apiUrl ||
  readCliCredentials()?.apiUrl ||
  DEFAULT_API_URL
).replace(/\/$/, '');

// If user ran `taskair-mcp auth`, run browser pairing flow
if (isAuthCommand) {
  runBrowserAuth(TASKAIR_API);
} else {
  startMcpServer();
}

async function startMcpServer() {
  // 2. Resolve API Key & API Secret
  const mcpConfigFile = readMcpConfigFile();
  const cliCreds = readCliCredentials();

  const TASKAIR_API_KEY =
    cliApiKey ||
    process.env.TASKAIR_API_KEY ||
    process.env.TASKAIR_TOKEN ||
    mcpConfigFile?.apiKey ||
    cliCreds?.apiKey ||
    '';

  const TASKAIR_API_SECRET =
    cliApiSecret ||
    process.env.TASKAIR_API_SECRET ||
    process.env.TASKAIR_PASSWORD ||
    mcpConfigFile?.apiSecret ||
    cliCreds?.apiSecret ||
    '';

  if (!TASKAIR_API_KEY || !TASKAIR_API_SECRET) {
    console.error('\n' + '='.repeat(68));
    console.error('  ✦ TaskAir MCP Server — Authentication Required');
    console.error('='.repeat(68));
    console.error('No credentials found. TaskAir MCP uses zero-knowledge API Key & Secret');
    console.error('pairing. Your master password is NEVER asked for or stored.\n');
    console.error('To authorize your AI agent in one step, run:');
    console.error('  👉  npx taskair-mcp auth\n');
    console.error('Or set environment variables in your client config:');
    console.error('  TASKAIR_API_KEY="ta_live_..."');
    console.error('  TASKAIR_API_SECRET="ts_live_..."');
    console.error(`  TASKAIR_API="${TASKAIR_API}"`);
    console.error('='.repeat(68) + '\n');
    process.exit(1);
  }

  // State tracked across sync cycles
  let currentUserId: string = 'mcp';
  let currentRevision: number = 1;

  // Helper to resolve short IDs to a single unique target ID
  function resolveUniqueId(tasks: Task[], id: string): { targetId?: string; errorText?: string } {
    const matches = tasks.filter(t => t.id === id || t.id.startsWith(id));
    if (matches.length === 0) {
      return { errorText: `Task with ID matching "${id}" not found.` };
    }
    if (matches.length > 1) {
      const list = matches.map(t => `- \`${t.id.substring(0, 8)}\`: ${t.description}`).join('\n');
      return { errorText: `"${id}" matches ${matches.length} tasks — use a longer/exact ID:\n${list}` };
    }
    return { targetId: matches[0].id };
  }

  // ─── Sync Helper Functions ──────────────────────────────────────────────────

  async function fetchTasks(): Promise<{ tasks: Task[]; version: string }> {
    try {
      const res = await fetch(`${TASKAIR_API}/api/v1/tasks`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${TASKAIR_API_KEY}`,
          'Content-Type': 'application/json',
        },
      });

      if (res.status === 404) {
        return { tasks: [], version: '' };
      }

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Sync download failed: ${res.status} ${text}`);
      }

      const json = (await res.json()) as any;
      if (!json.success || !json.data || !json.data.encrypted_blob) {
        return { tasks: [], version: '' };
      }

      if (json.data.userId || json.data.user_id) {
        currentUserId = json.data.userId || json.data.user_id;
      }
      if (json.data.revision) {
        currentRevision = json.data.revision;
      }

      const decrypted = await decrypt(json.data.encrypted_blob, TASKAIR_API_SECRET, {
        userId: currentUserId,
        revision: currentRevision,
        version: 2,
      });

      const bundle = JSON.parse(decrypted) as TaskBundle;
      return { tasks: bundle.tasks || [], version: json.data.checksum || '' };
    } catch (err) {
      console.error('Error fetching tasks from cloud:', err);
      throw new McpError(ErrorCode.InternalError, `Could not retrieve task list: ${(err as Error).message}`);
    }
  }

  async function uploadTasks(tasks: Task[], expectedVersion: string): Promise<void> {
    try {
      currentRevision = currentRevision + 1;
      const bundle: TaskBundle = {
        tasks,
        schema_version: '2',
        exported_at: new Date().toISOString(),
      };

      const plaintext = JSON.stringify(bundle);
      const blobChecksum = checksum(plaintext);
      const blob = await encrypt(plaintext, TASKAIR_API_SECRET, {
        userId: currentUserId || 'mcp',
        revision: currentRevision,
        version: 2,
      });

      const res = await fetch(`${TASKAIR_API}/api/v1/tasks`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${TASKAIR_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          encrypted_blob: blob,
          checksum: blobChecksum,
          expected_checksum: expectedVersion,
          device_id: 'mcp',
        }),
      });

      if (res.status === 409) {
        throw new McpError(ErrorCode.InternalError, 'Task list changed on another device — please retry.');
      }

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Sync upload failed: ${res.status} ${text}`);
      }
    } catch (err) {
      console.error('Error uploading tasks to cloud:', err);
      throw new McpError(ErrorCode.InternalError, `Could not sync changes to cloud: ${(err as Error).message}`);
    }
  }

  // ─── MCP Server Initialization ─────────────────────────────────────────────

  const server = new Server(
    {
      name: 'taskair-mcp',
      version: '2.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // ─── Register Tools List ───────────────────────────────────────────────────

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
              },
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
              },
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
                description: 'The UUID or short prefix ID of the task to complete',
              },
              note: {
                type: 'string',
                description: 'Optional completion note',
              },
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
              },
            },
          },
        },
        {
          name: 'search_tasks',
          description: 'Full-text search tasks by keyword, tag, or due date range.',
          inputSchema: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'Search keyword matching task description' },
              tags: { type: 'array', items: { type: 'string' }, description: 'List of tags to filter by' },
              due_before: { type: 'string', description: 'ISO due date string' },
            },
          },
        },
        {
          name: 'update_task',
          description: 'Update properties (description, priority, status, tags, due date) of an existing task.',
          inputSchema: {
            type: 'object',
            required: ['id'],
            properties: {
              id: { type: 'string', description: 'UUID or unique prefix ID of the task to update' },
              description: { type: 'string', description: 'New description' },
              priority: { type: 'string', enum: ['high', 'medium', 'low'], description: 'New priority level' },
              status: { type: 'string', enum: ['pending', 'in_progress', 'completed'], description: 'New status' },
              due_date: { type: 'string', description: 'New ISO due date string' },
              due: { type: 'string', description: 'Alias for due_date' },
              tags: { type: 'array', items: { type: 'string' }, description: 'New set of tags' },
            },
          },
        },
        {
          name: 'bulk_complete',
          description: 'Mark multiple tasks as completed in a single action.',
          inputSchema: {
            type: 'object',
            required: ['ids'],
            properties: {
              ids: { type: 'array', items: { type: 'string' }, description: 'List of task UUIDs' },
              note: { type: 'string', description: 'Optional completion note for all tasks' },
            },
          },
        },
        {
          name: 'get_overdue',
          description: 'Retrieve all pending or in-progress tasks that are past their due dates.',
          inputSchema: {
            type: 'object',
            properties: {},
          },
        },
      ],
    };
  });

  // ─── Tool Call Handler ─────────────────────────────────────────────────────

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      switch (name) {
        case 'list_tasks': {
          const filterStatus = (args?.status as string) || 'all';
          const filterPriority = (args?.priority as string) || 'all';
          const filterTag = (args?.tag as string) || '';

          const { tasks } = await fetchTasks();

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
          const rows = filtered
            .map(t => {
              const statusEmoji = t.status === 'completed' ? '✅' : t.status === 'in_progress' ? '⚡' : '⏳';
              const priorityEmoji = t.priority === 'high' ? '🔴 High' : t.priority === 'medium' ? '🟡 Medium' : '🟢 Low';
              const due = t.due_date ? new Date(t.due_date).toLocaleDateString() : '-';
              const tagsStr = t.tags.length > 0 ? t.tags.map(tag => `\`${tag}\``).join(', ') : '-';
              const shortId = `\`${t.id.substring(0, 8)}\``;
              return `| ${statusEmoji} | ${priorityEmoji} | ${t.description} | ${due} | ${tagsStr} | ${shortId} |`;
            })
            .join('\n');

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

          const { tasks, version } = await fetchTasks();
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
            vector_clock: { mcp: 1 },
          };

          const nextTasks = [...tasks, newTask];
          await uploadTasks(nextTasks, version);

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

          const { tasks, version } = await fetchTasks();
          const resolution = resolveUniqueId(tasks, taskId);
          if (resolution.errorText) {
            return {
              content: [{ type: 'text', text: resolution.errorText }],
              isError: true,
            };
          }

          const targetId = resolution.targetId!;
          const nextTasks = tasks.map(t => {
            if (t.id === targetId) {
              return {
                ...t,
                status: 'completed' as TaskStatus,
                completed_at: new Date().toISOString(),
                completion_note: note,
                updated_at: new Date().toISOString(),
              };
            }
            return t;
          });

          await uploadTasks(nextTasks, version);

          return {
            content: [{ type: 'text', text: `Task completed successfully.` }],
          };
        }

        case 'get_task_stats': {
          const { tasks } = await fetchTasks();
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
            ` - Low:    ${low}`,
          ].join('\n');

          return {
            content: [{ type: 'text', text: responseText }],
          };
        }

        case 'suggest_priorities': {
          const limit = (args?.limit as number) || 5;
          const { tasks } = await fetchTasks();

          const activeTasks = tasks.filter(t => t.status !== 'completed');

          const sorted = activeTasks.sort((a, b) => {
            const aOverdue = a.due_date && new Date(a.due_date) < new Date();
            const bOverdue = b.due_date && new Date(b.due_date) < new Date();

            if (aOverdue && !bOverdue) return -1;
            if (!aOverdue && bOverdue) return 1;

            const priorityWeights = { high: 3, medium: 2, low: 1 };
            const aWeight = priorityWeights[a.priority];
            const bWeight = priorityWeights[b.priority];

            if (aWeight !== bWeight) {
              return bWeight - aWeight;
            }

            return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
          });

          const suggestions = sorted.slice(0, limit);

          if (suggestions.length === 0) {
            return {
              content: [{ type: 'text', text: 'You have no active pending tasks!' }],
            };
          }

          const formatted = suggestions
            .map((t, idx) => {
              const priorityEmoji = t.priority === 'high' ? '🔴 High' : t.priority === 'medium' ? '🟡 Medium' : '🟢 Low';
              const due = t.due_date ? ` 📅 *Due: ${new Date(t.due_date).toLocaleDateString()}*` : '';
              const overdueMarker = t.due_date && new Date(t.due_date) < new Date() ? ' ⚠️ **[OVERDUE]**' : '';
              const shortId = `\`${t.id.substring(0, 8)}\``;
              return `${idx + 1}. **[${priorityEmoji}]** ${t.description}${due}${overdueMarker} *(ID: ${shortId})*`;
            })
            .join('\n');

          return {
            content: [{ type: 'text', text: `### 🚀 Suggested tasks to work on next:\n\n${formatted}` }],
          };
        }

        case 'search_tasks': {
          const query = ((args?.query as string) || '').toLowerCase();
          const filterTags = (args?.tags as string[]) || [];
          const dueBefore = (args?.due_before as string) || '';

          const { tasks } = await fetchTasks();
          let filtered = tasks;

          if (query) {
            filtered = filtered.filter(t => t.description.toLowerCase().includes(query));
          }
          if (filterTags.length > 0) {
            filtered = filtered.filter(t => filterTags.every(tag => t.tags.includes(tag)));
          }
          if (dueBefore) {
            const limitDate = new Date(dueBefore);
            filtered = filtered.filter(t => t.due_date && new Date(t.due_date) <= limitDate);
          }

          if (filtered.length === 0) {
            return {
              content: [{ type: 'text', text: 'No matching tasks found.' }],
            };
          }

          const tableHeader = '| Status | Priority | Description | Due Date | Tags | Short ID |\n| :---: | :---: | :--- | :--- | :--- | :---: |';
          const rows = filtered
            .map(t => {
              const statusEmoji = t.status === 'completed' ? '✅' : t.status === 'in_progress' ? '⚡' : '⏳';
              const priorityEmoji = t.priority === 'high' ? '🔴 High' : t.priority === 'medium' ? '🟡 Medium' : '🟢 Low';
              const due = t.due_date ? new Date(t.due_date).toLocaleDateString() : '-';
              const tagsStr = t.tags.length > 0 ? t.tags.map(tag => `\`${tag}\``).join(', ') : '-';
              const shortId = `\`${t.id.substring(0, 8)}\``;
              return `| ${statusEmoji} | ${priorityEmoji} | ${t.description} | ${due} | ${tagsStr} | ${shortId} |`;
            })
            .join('\n');

          return {
            content: [{ type: 'text', text: `### 🔍 Search results (${filtered.length} matches):\n\n${tableHeader}\n${rows}` }],
          };
        }

        case 'update_task': {
          const id = args?.id as string;
          const description = args?.description as string;
          const priority = args?.priority as Priority;
          const status = args?.status as TaskStatus;
          const due_date = (args?.due_date || args?.due) as string;
          const tags = args?.tags as string[];

          if (!id) {
            throw new McpError(ErrorCode.InvalidParams, 'Task ID (id) is required.');
          }

          const { tasks, version } = await fetchTasks();
          const resolution = resolveUniqueId(tasks, id);
          if (resolution.errorText) {
            return {
              content: [{ type: 'text', text: resolution.errorText }],
              isError: true,
            };
          }

          const targetId = resolution.targetId!;
          const nextTasks = tasks.map(t => {
            if (t.id === targetId) {
              const updated = { ...t };
              if (description !== undefined) updated.description = description;
              if (priority !== undefined) updated.priority = priority;
              if (status !== undefined) {
                updated.status = status;
                if (status === 'completed') {
                  updated.completed_at = new Date().toISOString();
                } else {
                  updated.completed_at = undefined;
                }
              }
              if (due_date !== undefined) {
                updated.due_date = due_date ? new Date(due_date).toISOString() : undefined;
              }
              if (tags !== undefined) updated.tags = tags;

              updated.updated_at = new Date().toISOString();
              updated.vector_clock = { ...t.vector_clock, mcp: (t.vector_clock['mcp'] || 0) + 1 };

              return updated;
            }
            return t;
          });

          await uploadTasks(nextTasks, version);

          return {
            content: [{ type: 'text', text: `Task updated successfully.` }],
          };
        }

        case 'bulk_complete': {
          const ids = args?.ids as string[];
          const note = args?.note as string;

          if (!ids || ids.length === 0) {
            throw new McpError(ErrorCode.InvalidParams, 'IDs list (ids) is required.');
          }

          const { tasks, version } = await fetchTasks();
          const targetIds: string[] = [];
          for (const id of ids) {
            const resolution = resolveUniqueId(tasks, id);
            if (resolution.errorText) {
              return {
                content: [{ type: 'text', text: resolution.errorText }],
                isError: true,
              };
            }
            targetIds.push(resolution.targetId!);
          }

          const nextTasks = tasks.map(t => {
            if (targetIds.includes(t.id)) {
              return {
                ...t,
                status: 'completed' as TaskStatus,
                completed_at: new Date().toISOString(),
                completion_note: note || t.completion_note,
                updated_at: new Date().toISOString(),
                vector_clock: { ...t.vector_clock, mcp: (t.vector_clock['mcp'] || 0) + 1 },
              };
            }
            return t;
          });

          await uploadTasks(nextTasks, version);

          return {
            content: [{ type: 'text', text: `Successfully completed ${targetIds.length} tasks.` }],
          };
        }

        case 'get_overdue': {
          const { tasks } = await fetchTasks();
          const now = new Date();
          const overdue = tasks.filter(t => t.due_date && t.status !== 'completed' && new Date(t.due_date) < now);

          if (overdue.length === 0) {
            return {
              content: [{ type: 'text', text: 'Nice job! You have no overdue tasks.' }],
            };
          }

          const tableHeader = '| Priority | Description | Due Date | Tags | Short ID |\n| :---: | :--- | :--- | :--- | :---: |';
          const rows = overdue
            .map(t => {
              const priorityEmoji = t.priority === 'high' ? '🔴 High' : t.priority === 'medium' ? '🟡 Medium' : '🟢 Low';
              const due = t.due_date ? new Date(t.due_date).toLocaleDateString() : '-';
              const tagsStr = t.tags.length > 0 ? t.tags.map(tag => `\`${tag}\``).join(', ') : '-';
              const shortId = `\`${t.id.substring(0, 8)}\``;
              return `| ${priorityEmoji} | ${t.description} | **${due}** | ${tagsStr} | ${shortId} |`;
            })
            .join('\n');

          return {
            content: [{ type: 'text', text: `### ⚠️ Found ${overdue.length} overdue task${overdue.length === 1 ? '' : 's'}:\n\n${tableHeader}\n${rows}` }],
          };
        }

        default:
          throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
      }
    } catch (err) {
      return {
        content: [{ type: 'text', text: `Error executing tool "${name}": ${(err as Error).message}` }],
        isError: true,
      };
    }
  });

  // ─── Server Start ──────────────────────────────────────────────────────────

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('TaskAir MCP server running on stdio');
}
