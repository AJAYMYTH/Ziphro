#!/usr/bin/env node
import React from 'react';
import { render } from 'ink';
import { program } from 'commander';
import { registerConfig } from './commands/config.js';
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
import { registerUpgrade } from './commands/upgrade.js';
import { registerDashboard } from './commands/dashboard.js';
import { InteractiveDashboard } from './components/InteractiveDashboard.js';
import { CLI_VERSION } from './lib/version.js';

// ─── Program Setup ────────────────────────────────────────────────────────────

program
  .name('taskair')
  .description(
    '✦ Privacy-first task management with E2E encryption · AI-native · CLI · MCP · Web',
  )
  .version(CLI_VERSION, '-v, --version', 'Output the current version')
  .helpOption('-h, --help', 'Display help information');

// ─── Register All Commands ────────────────────────────────────────────────────

// Interactive TUI
registerDashboard(program);

// Auth & setup
registerConfig(program);
registerLogin(program);
registerLogout(program);
registerWhoami(program);
registerUpgrade(program);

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

// ─── Banner for Help Text ─────────────────────────────────────────────────────

program.addHelpText(
  'beforeAll',
  `
████████╗ █████╗ ███████╗██╗  ██╗   █████╗ ██╗██████╗ 
╚══██╔══╝██╔══██╗██╔════╝██║ ██╔╝  ██╔══██╗██║██╔══██╗
   ██║   ███████║███████╗█████╔╝   ███████║██║██████╔╝
   ██║   ██╔══██║╚════██║██╔═██╗   ██╔══██║██║██╔══██╗
   ██║   ██║  ██║███████║██║  ██╗  ██║  ██║██║██║  ██║
   ╚═╝   ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝  ╚═╝  ╚═╝╚═╝╚═╝  ╚═╝

  ✦ CLI · MCP · Web ✦
`,
);

// ─── Parse / Default Interactive Action ───────────────────────────────────────

const args = [...process.argv];
const aliasMap: Record<string, string> = {
  '-a': 'add',
  '-l': 'list',
  '-d': 'done',
  '-r': 'remove',
  '-e': 'edit',
};

if (args[2] && aliasMap[args[2]]) {
  args[2] = aliasMap[args[2]];
}

// If invoked without arguments in an interactive terminal, launch the Interactive Dashboard!
if (args.length <= 2 && process.stdout.isTTY) {
  render(React.createElement(InteractiveDashboard));
} else {
  program.parseAsync(args).catch((err) => {
    console.error(`\n✗ ${err.message}`);
    process.exit(1);
  });
}
