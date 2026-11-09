import React from 'react';
import { Box, Text } from 'ink';
import { BRAND } from '../lib/theme.js';

// Production-grade TASK AIR ASCII Block Wordmark
// Split into TASK (bone white) and AIR (Cursor orange) for executive developer aesthetic
const LOGO_LINES = [
  { task: '████████╗ █████╗ ███████╗██╗  ██╗   ', air: '█████╗ ██╗██████╗ ' },
  { task: '╚══██╔══╝██╔══██╗██╔════╝██║ ██╔╝  ', air: '██╔══██╗██║██╔══██╗' },
  { task: '   ██║   ███████║███████╗█████╔╝   ', air: '███████║██║██████╔╝' },
  { task: '   ██║   ██╔══██║╚════██║██╔═██╗   ', air: '██╔══██║██║██╔══██╗' },
  { task: '   ██║   ██║  ██║███████║██║  ██╗  ', air: '██║  ██║██║██║  ██║' },
  { task: '   ╚═╝   ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝  ', air: '╚═╝  ╚═╝╚═╝╚═╝  ╚═╝' },
];

const TAGLINE = '✦ CLI · MCP · E2EE VAULT ✦';

export function AsciiHeader(): React.ReactElement {
  return (
    <Box flexDirection="column" marginBottom={1}>
      {LOGO_LINES.map((line, i) => (
        <Box key={i}>
          <Text color={BRAND.white} bold>{line.task}</Text>
          <Text color={BRAND.orange} bold>{line.air}</Text>
        </Box>
      ))}
      <Box marginTop={0}>
        <Text color={BRAND.muted}>{' '}{TAGLINE}</Text>
      </Box>
      <Box marginTop={0}>
        <Text color={BRAND.borderDark}>{'─'.repeat(54)}</Text>
      </Box>
    </Box>
  );
}

export function MiniHeader(): React.ReactElement {
  return (
    <Box flexDirection="column" marginBottom={0}>
      {LOGO_LINES.map((line, i) => (
        <Box key={i}>
          <Text color={BRAND.white} bold>{line.task}</Text>
          <Text color={BRAND.orange} bold>{line.air}</Text>
        </Box>
      ))}
      <Box marginTop={0}>
        <Text color={BRAND.muted}>{' '}{TAGLINE}</Text>
      </Box>
    </Box>
  );
}
