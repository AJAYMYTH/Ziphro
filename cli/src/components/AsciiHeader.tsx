import React from 'react';
import { Box, Text } from 'ink';

const LOGO = [
  '████████╗ █████╗ ███████╗██╗  ██╗   █████╗ ██╗██████╗ ',
  '╚══██╔══╝██╔══██╗██╔════╝██║ ██╔╝  ██╔══██╗██║██╔══██╗',
  '   ██║   ███████║███████╗█████╔╝   ███████║██║██████╔╝',
  '   ██║   ██╔══██║╚════██║██╔═██╗   ██╔══██║██║██╔══██╗',
  '   ██║   ██║  ██║███████║██║  ██╗  ██║  ██║██║██║  ██║',
  '   ╚═╝   ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝  ╚═╝  ╚═╝╚═╝╚═╝  ╚═╝',
];

const TAGLINE = '  ✦ Space-themed · Privacy-first · AI-native task management ✦';

export function AsciiHeader(): React.ReactElement {
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Box flexDirection="column">
        {LOGO.map((line, i) => (
          <Text key={i} color="magenta" bold>
            {line}
          </Text>
        ))}
      </Box>
      <Text color="cyan" dimColor>
        {TAGLINE}
      </Text>
      <Box marginTop={0}>
        <Text color="#7B61FF">{'─'.repeat(60)}</Text>
      </Box>
    </Box>
  );
}

export function MiniHeader(): React.ReactElement {
  return (
    <Box marginBottom={1}>
      <Text color="magenta" bold>
        ✦{' '}
      </Text>
      <Text color="cyan" bold>
        TaskAir
      </Text>
      <Text color="#7B61FF"> — Space-grade task management</Text>
    </Box>
  );
}
