import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import { BRAND } from '../lib/theme.js';

const STARS = ['✦', '✧', '★', '☆', '✸', '✹', '✺', '✻', '✼', '✽'];

interface StarBurstProps {
  label: string;
  color?: string;
}

function randomStar(): string {
  return STARS[Math.floor(Math.random() * STARS.length)] ?? '✦';
}

function randomStars(count: number): string {
  return Array.from({ length: count }, () => randomStar()).join(' ');
}

export function StarBurst({
  label,
  color = BRAND.orange,
}: StarBurstProps): React.ReactElement {
  const [frame, setFrame] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setFrame((f) => {
        if (f >= 5) {
          clearInterval(timer);
          setDone(true);
          return f;
        }
        return f + 1;
      });
    }, 80);
    return () => clearInterval(timer);
  }, []);

  if (done) {
    return (
      <Box>
        <Text color={BRAND.success} bold>
          ✓{' '}
        </Text>
        <Text color={BRAND.white} bold>
          {label}
        </Text>
      </Box>
    );
  }

  const count = Math.min(frame + 1, 4);
  return (
    <Box flexDirection="column">
      <Box>
        <Text color={color as any}>{randomStars(count)} </Text>
        <Text color={BRAND.white} bold>
          {label}
        </Text>
        <Text color={color as any}> {randomStars(count)}</Text>
      </Box>
    </Box>
  );
}

// ─── Success / Error badges ───────────────────────────────────────────────────

interface StatusBadgeProps {
  type: 'success' | 'error' | 'info' | 'warn';
  message: string;
}

export function StatusBadge({
  type,
  message,
}: StatusBadgeProps): React.ReactElement {
  const config = {
    success: { icon: '✓', color: BRAND.success },
    error: { icon: '✗', color: BRAND.error },
    info: { icon: '→', color: BRAND.info },
    warn: { icon: '⚠', color: BRAND.warning },
  }[type];

  return (
    <Box>
      <Text color={config.color} bold>
        {config.icon}{' '}
      </Text>
      <Text color={type === 'error' ? BRAND.error : BRAND.white}>{message}</Text>
    </Box>
  );
}
