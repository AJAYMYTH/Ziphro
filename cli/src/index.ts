#!/usr/bin/env node
import { program } from 'commander';
import { registerConfigure } from './commands/configure.js';
import { registerLogin } from './commands/login.js';
import { registerLogout } from './commands/logout.js';
import { registerWhoami } from './commands/whoami.js';
import { registerAdd } from './commands/add.js';
import { registerList } from './commands/list.js';
import { registerDone } from './commands/done.js';
import { registerRemove } from './commands/remove.js';
import { registerEdit } from './commands/edit.js';
import { registerStats } from './commands/stats.js';
import { registerSync } from './commands/sync.js';
import { registerExport } from './commands/export.js';

// ─── Program Setup ────────────────────────────────────────────────────────────

program
  .name('taskair')
  .description(
    '✦ Space-themed task management with E2E encryption · AI-native · Privacy-first',
  )
  .version('1.0.0', '-v, --version', 'Output the current version')
  .helpOption('-h, --help', 'Display help information');

// ─── Register All Commands ────────────────────────────────────────────────────

// Auth & setup
registerConfigure(program);
registerLogin(program);
registerLogout(program);
registerWhoami(program);

// Task management (P0 commands)
registerAdd(program);
registerList(program);
registerDone(program);
registerRemove(program);
registerEdit(program);

// Analytics & data
registerStats(program);
registerSync(program);
registerExport(program);

// ─── Default: show ASCII banner + help ───────────────────────────────────────

program.addHelpText(
  'beforeAll',
  `
╔══════════════════════════════════════════════════════════════╗
║  ✦  T A S K A I R  —  Space-grade task management  ✦        ║
║     End-to-end encrypted · AI-native · Developer-first       ║
╚══════════════════════════════════════════════════════════════╝
`,
);

// ─── Parse ────────────────────────────────────────────────────────────────────

program.parseAsync(process.argv).catch((err) => {
  console.error(`\n✗ ${err.message}`);
  process.exit(1);
});
