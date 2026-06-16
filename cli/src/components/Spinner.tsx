import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';

// Orbital ring animation frames
const ORBIT_FRAMES = ['◐', '◓', '◑', '◒'];
const STAR_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

interface SpinnerProps {
  label?: string;
  type?: 'orbit' | 'star';
  color?: string;
}

export function Spinner({
  label = 'Loading...',
  type = 'orbit',
  color = 'cyan',
}: SpinnerProps): React.ReactElement {
  const frames = type === 'orbit' ? ORBIT_FRAMES : STAR_FRAMES;
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setFrame((f) => (f + 1) % frames.length);
    }, 80);
    return () => clearInterval(timer);
  }, [frames.length]);

  return (
    <Box>
      <Text color={color as any} bold>
        {frames[frame]}{' '}
      </Text>
      <Text color="white">{label}</Text>
    </Box>
  );
}
