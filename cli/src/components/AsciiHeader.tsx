import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';

const LOGO = [
  '████████╗ █████╗ ███████╗██╗  ██╗   █████╗ ██╗██████╗ ',
  '╚══██╔══╝██╔══██╗██╔════╝██║ ██╔╝  ██╔══██╗██║██╔══██╗',
  '   ██║   ███████║███████╗█████╔╝   ███████║██║██████╔╝',
  '   ██║   ██╔══██║╚════██║██╔═██╗   ██╔══██║██║██╔══██╗',
  '   ██║   ██║  ██║███████║██║  ██╗  ██║  ██║██║██║  ██║',
  '   ╚═╝   ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝  ╚═╝  ╚═╝╚═╝╚═╝  ╚═╝',
];

// Premium color wave palette — hot pink → violet → indigo → cyan → back
const WAVE_COLORS = [
  '#FF0080',
  '#EE40FB',
  '#B44FFF',
  '#7B61FF',
  '#5B8AFF',
  '#00D4FF',
  '#5B8AFF',
  '#7B61FF',
  '#B44FFF',
  '#EE40FB',
];

// Pulsing divider color palette
const DIVIDER_COLORS = [
  '#7B61FF',
  '#B44FFF',
  '#FF0080',
  '#B44FFF',
  '#7B61FF',
  '#5B8AFF',
  '#00D4FF',
  '#5B8AFF',
];

const TAGLINE = '✦ CLI · MCP · Web ✦';
const DIVIDER_LEN = 60;

// ─── Animated divider ────────────────────────────────────────────────────────

function AnimatedDivider(): React.ReactElement {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setFrame((f) => (f + 1) % DIVIDER_COLORS.length);
    }, 280);
    return () => clearInterval(id);
  }, []);

  return <Text color={DIVIDER_COLORS[frame]}>{'─'.repeat(DIVIDER_LEN)}</Text>;
}

// ─── Premium animated header ─────────────────────────────────────────────────

function PremiumHeader(): React.ReactElement {
  // how many logo lines are visible so far
  const [visibleLines, setVisibleLines] = useState(0);
  // current frame for the color wave
  const [colorFrame, setColorFrame] = useState(0);
  // how many chars of the tagline have been typed
  const [taglineChars, setTaglineChars] = useState(0);
  // whether to show the divider
  const [showDivider, setShowDivider] = useState(false);

  const revealed = visibleLines >= LOGO.length;

  // Phase 1 — reveal one line every 55 ms
  useEffect(() => {
    if (visibleLines >= LOGO.length) return;
    const id = setTimeout(() => setVisibleLines((v) => v + 1), 55);
    return () => clearTimeout(id);
  }, [visibleLines]);

  // Phase 2 — after full reveal, run color wave at 110 ms per frame
  useEffect(() => {
    if (!revealed) return;
    const id = setInterval(() => {
      setColorFrame((f) => (f + 1) % WAVE_COLORS.length);
    }, 110);
    return () => clearInterval(id);
  }, [revealed]);

  // Phase 3 — typewriter tagline at 38 ms per character
  useEffect(() => {
    if (!revealed || taglineChars >= TAGLINE.length) return;
    const id = setTimeout(() => setTaglineChars((c) => c + 1), 38);
    return () => clearTimeout(id);
  }, [revealed, taglineChars]);

  // Phase 4 — show divider once tagline is complete
  useEffect(() => {
    if (taglineChars >= TAGLINE.length && !showDivider) {
      setShowDivider(true);
    }
  }, [taglineChars, showDivider]);

  return (
    <Box flexDirection="column" marginBottom={1}>
      {/* Logo with color wave */}
      <Box flexDirection="column">
        {LOGO.slice(0, visibleLines).map((line, i) => {
          // Stagger each line's color position by 2 steps so the wave flows top-down
          const colorIdx = (i * 2 + colorFrame) % WAVE_COLORS.length;
          return (
            <Text key={i} color={revealed ? WAVE_COLORS[colorIdx] : '#B44FFF'} bold>
              {line}
            </Text>
          );
        })}
      </Box>

      {/* Typewriter tagline */}
      {revealed && taglineChars > 0 && (
        <Box marginTop={0}>
          <Text color="#00D4FF" bold>
            {'  '}
            {TAGLINE.slice(0, taglineChars)}
            {/* blinking cursor while typing */}
            {taglineChars < TAGLINE.length ? (
              <Text color="#7B61FF">▌</Text>
            ) : null}
          </Text>
        </Box>
      )}

      {/* Animated divider */}
      {showDivider && (
        <Box marginTop={0}>
          <AnimatedDivider />
        </Box>
      )}
    </Box>
  );
}

// ─── Exports ─────────────────────────────────────────────────────────────────

export function AsciiHeader(): React.ReactElement {
  return <PremiumHeader />;
}

export function MiniHeader(): React.ReactElement {
  return <PremiumHeader />;
}
