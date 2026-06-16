import type { Command } from 'commander';
import { getAllTasks } from '../lib/storage.js';
import type { TaskBundle } from '../lib/types.js';
import { writeFileSync } from 'fs';

function tasksToCSV(bundle: TaskBundle): string {
  const headers = ['id', 'description', 'priority', 'status', 'tags', 'due_date', 'created_at', 'updated_at', 'completed_at', 'completion_note'];
  const rows = bundle.tasks.map((t) => [
    t.id,
    `"${t.description.replace(/"/g, '""')}"`,
    t.priority,
    t.status,
    `"${t.tags.join(';')}"`,
    t.due_date ?? '',
    t.created_at,
    t.updated_at,
    t.completed_at ?? '',
    t.completion_note ? `"${t.completion_note.replace(/"/g, '""')}"` : '',
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

function tasksToMarkdown(bundle: TaskBundle): string {
  const lines = [
    '# TaskAir Export',
    `_Exported at: ${bundle.exported_at}_`,
    '',
    '| ID | Description | Priority | Status | Due | Tags |',
    '|---|---|---|---|---|---|',
  ];

  for (const t of bundle.tasks) {
    lines.push(
      `| ${t.id.slice(0, 8)} | ${t.description} | ${t.priority} | ${t.status} | ${t.due_date ?? '—'} | ${t.tags.join(', ')} |`,
    );
  }

  return lines.join('\n');
}

export function registerExport(program: Command): void {
  program
    .command('export')
    .description('Export tasks to JSON, CSV, or Markdown')
    .option('-f, --format <format>', 'Export format: json | csv | markdown', 'json')
    .option('-o, --output <file>', 'Output file path (default: stdout)')
    .action((options: { format: string; output?: string }) => {
      const tasks = getAllTasks();
      const bundle: TaskBundle = {
        tasks,
        schema_version: '1',
        exported_at: new Date().toISOString(),
      };

      let content: string;

      switch (options.format) {
        case 'csv':
          content = tasksToCSV(bundle);
          break;
        case 'markdown':
          content = tasksToMarkdown(bundle);
          break;
        default:
          content = JSON.stringify(bundle, null, 2);
      }

      if (options.output) {
        writeFileSync(options.output, content, 'utf8');
        console.log(`✓ Exported ${tasks.length} tasks to ${options.output}`);
      } else {
        console.log(content);
      }
    });
}
