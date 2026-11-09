import React from 'react';

/**
 * Native, zero-dependency SVG Atom loading indicator.
 * Renders three orbital ellipses spinning in 3D perspective around a nucleus,
 * styled in TaskAir Cursor Orange (#f54e00).
 * Free from React 19 style-hoisting bugs and 100% SSR-safe.
 */
export function Atom({
  size = 24,
  color = '#f54e00',
  duration = 1600,
  className = '',
}: {
  size?: number;
  color?: string;
  duration?: number;
  easing?: string;
  playState?: 'running' | 'paused';
  className?: string;
}) {
  const c = color.startsWith('var(') ? '#f54e00' : color;
  const dur = `${duration}ms`;

  return (
    <div
      className={`ld-atom-native ${className}`}
      style={{
        width: size,
        height: size,
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ overflow: 'visible' }}
      >
        {/* Core Nucleus */}
        <circle cx="50" cy="50" r="7" fill={c} opacity="0.9" />

        {/* Orbit Ring 1 (0 deg) */}
        <g style={{ transformOrigin: '50px 50px', animation: `taskair-spin ${dur} linear infinite` }}>
          <ellipse cx="50" cy="50" rx="44" ry="17" stroke={c} strokeWidth="3.5" strokeOpacity="0.8" fill="none" />
          <circle cx="94" cy="50" r="4.5" fill={c} />
        </g>

        {/* Orbit Ring 2 (60 deg) */}
        <g
          transform="rotate(60 50 50)"
          style={{ transformOrigin: '50px 50px', animation: `taskair-spin ${dur} linear infinite reverse` }}
        >
          <ellipse cx="50" cy="50" rx="44" ry="17" stroke={c} strokeWidth="3.5" strokeOpacity="0.75" fill="none" />
          <circle cx="6" cy="50" r="4.5" fill={c} />
        </g>

        {/* Orbit Ring 3 (120 deg) */}
        <g
          transform="rotate(120 50 50)"
          style={{ transformOrigin: '50px 50px', animation: `taskair-spin ${dur} cubic-bezier(0.4, 0, 0.2, 1) infinite` }}
        >
          <ellipse cx="50" cy="50" rx="44" ry="17" stroke={c} strokeWidth="3.5" strokeOpacity="0.75" fill="none" />
          <circle cx="94" cy="50" r="4.5" fill={c} />
        </g>
      </svg>
    </div>
  );
}

export interface LoadingDevSlotProps {
  variant?: 'atom' | 'spinner' | 'pulse' | 'orbit' | 'skeleton' | 'custom';
  size?: number;
  color?: string;
  duration?: number;
  easing?: 'linear' | 'ease-in-out' | 'stacked';
  playState?: 'running' | 'paused';
  label?: string;
  customSvg?: React.ReactNode;
  className?: string;
}

/**
 * Dedicated hook/slot for loading-dev loaders (including Atom).
 * Renders Atom three-ring tumbling animation with Cursor Orange (#f54e00) by default.
 */
export function LoadingDevSlot({
  variant = 'atom',
  size = 24,
  color = 'var(--color-primary, #f54e00)',
  duration = 1800,
  easing = 'ease-in-out',
  playState = 'running',
  label,
  customSvg,
  className = '',
}: LoadingDevSlotProps) {
  if (customSvg) {
    return (
      <div className={`loading-dev-slot ${className}`} style={{ width: size, height: size }}>
        {customSvg}
        {label && <span style={{ marginLeft: 8, fontSize: 13, color: 'var(--color-muted)' }}>{label}</span>}
      </div>
    );
  }

  if (variant === 'skeleton') {
    return (
      <div
        className={`loading-skeleton-bar ${className}`}
        style={{ width: '100%', height: size, minHeight: 16 }}
      />
    );
  }

  // Atom loader from loading-dev
  if (variant === 'atom') {
    return (
      <div
        className={`loading-dev-slot ${className}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: label ? '10px' : 0,
        }}
      >
        <Atom
          size={size}
          color={color.startsWith('var(') ? '#f54e00' : color}
          duration={duration}
          easing={easing}
          playState={playState}
        />
        {label && <span style={{ fontSize: 13, color: 'var(--color-muted)', fontWeight: 500 }}>{label}</span>}
      </div>
    );
  }

  // Orbit loader
  if (variant === 'orbit') {
    return (
      <div
        className={`loading-dev-slot ${className}`}
        style={{
          width: size,
          height: size,
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="animate-taskair-spin"
        >
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" strokeOpacity="0.15" />
          <circle
            cx="12"
            cy="12"
            r="9"
            stroke={color}
            strokeWidth="2.5"
            strokeDasharray="14 42"
            strokeLinecap="round"
          />
        </svg>
        {label && <span style={{ marginLeft: 8, fontSize: 13, color: 'var(--color-muted)' }}>{label}</span>}
      </div>
    );
  }

  // Default 'spinner'
  return (
    <div
      className={`loading-dev-slot ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="animate-taskair-spin"
        style={{ color }}
      >
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2.5" strokeOpacity="0.2" />
        <path
          d="M12 2C6.47715 2 2 6.47715 2 12C2 14.5 3 16.8 4.6 18.5"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      {label && <span style={{ marginLeft: 8, fontSize: 13, color: 'var(--color-muted)' }}>{label}</span>}
    </div>
  );
}

/**
 * ServerLoadingState displays an editorial, centered loading screen
 * featuring the loading-dev Atom tumbling rings animation for server operations
 * in Cursor Orange (#f54e00) with weight 400 typography.
 */
export function ServerLoadingState({
  title = 'Loading data from server…',
  subtitle = 'Decrypting zero-knowledge workspace with AES-256-GCM',
  size = 48,
  color = '#f54e00',
  duration = 1600,
}: {
  title?: string;
  subtitle?: string;
  size?: number;
  color?: string;
  duration?: number;
}) {
  return (
    <div
      className="animate-taskair-fade-in"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '260px',
        padding: '48px 24px',
        textAlign: 'center',
      }}
    >
      {/* Atom Loading Animation in Cursor Orange */}
      <div style={{ marginBottom: '24px' }}>
        <Atom
          size={size}
          color={color}
          duration={duration}
          easing="ease-in-out"
        />
      </div>

      {/* Title with display-sm (weight 400, negative tracking) */}
      <h3
        className="display-sm"
        style={{
          color: 'var(--color-ink)',
          marginBottom: '8px',
        }}
      >
        {title}
      </h3>

      {/* Subtitle */}
      {subtitle && (
        <p
          className="body-sm"
          style={{
            color: 'var(--color-body)',
            maxWidth: '420px',
            lineHeight: 1.5,
          }}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}

/**
 * TransitionsDevWrapper provides animation container states for transitions.dev
 * card cascades, modal reveals, and column layout morphs.
 */
export function TransitionsDevWrapper({
  children,
  animation = 'fade-up',
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  animation?: 'fade-up' | 'scale-in' | 'slide-in' | 'none';
  delay?: number;
  className?: string;
}) {
  const animClass =
    animation === 'fade-up'
      ? 'animate-taskair-slide-up'
      : animation === 'scale-in'
      ? 'animate-taskair-scale-in'
      : animation === 'slide-in'
      ? 'animate-taskair-fade-in'
      : '';

  return (
    <div
      className={`${animClass} ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

/**
 * Lightweight Toast Notification component styled with Cursor ink surface and hairline depth.
 */
export function TaskToast({
  message,
  type = 'info',
  onClose,
}: {
  message: string;
  type?: 'success' | 'info' | 'warning' | 'error';
  onClose?: () => void;
}) {
  const icon =
    type === 'success'
      ? '✓'
      : type === 'warning'
      ? '⚠'
      : type === 'error'
      ? '✗'
      : '✦';

  const iconColor =
    type === 'success'
      ? 'var(--color-semantic-success, #1f8a65)'
      : type === 'warning'
      ? 'var(--color-warning, #c08532)'
      : type === 'error'
      ? 'var(--color-semantic-error, #cf2d56)'
      : 'var(--color-primary, #f54e00)';

  return (
    <div
      className="toast-notification"
      role="status"
      style={{
        background: 'var(--color-ink, #26251e)',
        color: 'var(--color-canvas, #f7f7f4)',
        border: '1px solid var(--color-hairline-strong, #cfcdc4)',
        borderRadius: 'var(--rounded-md, 8px)',
        boxShadow: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '10px',
        padding: '10px 16px',
        fontSize: '13px',
        fontFamily: 'var(--font-sans)',
        fontWeight: 500,
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        zIndex: 250,
      }}
    >
      <span style={{ color: iconColor, fontWeight: 700, fontSize: '15px' }}>{icon}</span>
      <span>{message}</span>
      {onClose && (
        <button
          onClick={onClose}
          style={{
            marginLeft: 8,
            background: 'transparent',
            border: 'none',
            color: 'var(--color-muted-soft, #a09c92)',
            cursor: 'pointer',
            padding: '0 4px',
            fontSize: 14,
            lineHeight: 1,
          }}
          aria-label="Close notification"
        >
          ✕
        </button>
      )}
    </div>
  );
}
