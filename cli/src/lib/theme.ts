// TaskAir CLI Unified Brand Design System
// Developer-focused dark theme: Cursor Orange, Architectural Bone White, Dark Graphite Slate

export const BRAND = {
  // Primary brand accents
  orange: '#f54e00',
  white: '#f5f4ef',
  muted: '#73726c',
  subtle: '#8e8e93',
  border: '#3a3a3c',
  borderDark: '#2a2a28',

  // Semantic status colors
  success: '#22c55e',
  warning: '#eab308',
  error: '#ef4444',
  info: '#06b6d4',
  tag: '#a78bfa',
} as const;

export type BrandColor = typeof BRAND[keyof typeof BRAND];

