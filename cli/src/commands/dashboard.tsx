import React from 'react';
import { render } from 'ink';
import type { Command } from 'commander';
import { InteractiveDashboard } from '../components/InteractiveDashboard.js';

export function registerDashboard(program: Command): void {
  program
    .command('dashboard')
    .alias('dash')
    .alias('tui')
    .description('Launch the full interactive TUI Command Deck with live task navigation')
    .action(() => {
      render(React.createElement(InteractiveDashboard));
    });
}
