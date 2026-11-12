import React from 'react';
import { Box, Text } from 'ink';
import { BRAND } from '../lib/theme.js';

// Production-grade ZIPHRO ASCII Block Wordmark
// Split into ZIPH (bone white) and RO (Cursor orange) for executive developer aesthetic
const LOGO_LINES = [
  { ziph: '███████╗██╗██████╗ ██╗  ██╗', ro: '██████╗  ██████╗ ' },
  { ziph: '╚══███╔╝██║██╔══██╗██║  ██║', ro: '██╔══██╗██╔═══██╗' },
  { ziph: '  ███╔╝ ██║██████╔╝███████║', ro: '██████╔╝██║   ██║' },
  { ziph: ' ███╔╝  ██║██╔═══╝ ██╔══██║', ro: '██╔══██╗██║   ██║' },
  { ziph: '███████╗██║██║     ██║  ██║', ro: '██║  ██║╚██████╔╝' },
  { ziph: '╚══════╝╚═╝╚═╝     ╚═╝  ╚═╝', ro: '╚═╝  ╚═╝ ╚═════╝ ' },
];

const TAGLINE = '✦ CLI · MCP · E2EE VAULT ✦';

export function AsciiHeader(): React.ReactElement {
  return (
    <Box flexDirection="column" marginBottom={1}>
      {LOGO_LINES.map((line, i) => (
        <Box key={i}>
          <Text color={BRAND.white} bold>{line.ziph}</Text>
          <Text color={BRAND.orange} bold>{line.ro}</Text>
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
          <Text color={BRAND.white} bold>{line.ziph}</Text>
          <Text color={BRAND.orange} bold>{line.ro}</Text>
        </Box>
      ))}
      <Box marginTop={0}>
        <Text color={BRAND.muted}>{' '}{TAGLINE}</Text>
      </Box>
    </Box>
  );
}
