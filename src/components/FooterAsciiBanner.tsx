import React, { useState, useEffect, useRef, useCallback } from 'react';
import GradientASCII from './GradientASCII.jsx';

const TARGET_WORD = 'TASKAIR';
const ASCII_GLYPHS = ' =+xX0S8#@'; // Exact glyphs from GradientASCII default
const INTRO_SECONDS = 2.4; // Exact INTRO_SECONDS from GradientASCII
const TICK_INTERVAL_MS = 50; // 20 updates per second (matches uGlyphTime * 20.0)

export default function FooterAsciiBanner() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [lettersState, setLettersState] = useState<
    Array<{ char: string; reveal: number; locked: boolean; glow: number }>
  >(() =>
    [...TARGET_WORD].map(() => ({
      char: ' ',
      reveal: 0,
      locked: false,
      glow: 0,
    }))
  );
  const [isInView, setIsInView] = useState(false);
  const [isFullyRevealed, setIsFullyRevealed] = useState(false);
  const animFrameRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const lastTickTimeRef = useRef<number>(0);

  // Reset helper to restart the animation cleanly
  const resetAnimation = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
    }
    setIsInView(false);
    setIsFullyRevealed(false);
    startTimeRef.current = 0;
    setLettersState(
      [...TARGET_WORD].map(() => ({
        char: ' ',
        reveal: 0,
        locked: false,
        glow: 0,
      }))
    );
  }, []);

  // 1. Viewport observer: restarts animation every time user scrolls to footer
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting) {
          setIsInView(true);
        } else {
          // User scrolled away from footer: reset so it reloads when scrolled back
          resetAnimation();
        }
      },
      { threshold: 0.12 }
    );

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    return () => observer.disconnect();
  }, [resetAnimation]);

  // 2. Return-to-home scroll listener: if user scrolls back to top of page, reset
  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          if (window.scrollY < 100) {
            resetAnimation();
          }
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [resetAnimation]);

  // 3. Exact Shader-Identical Reveal Animation
  useEffect(() => {
    if (!isInView) return;

    startTimeRef.current = performance.now();
    lastTickTimeRef.current = 0;

    const tick = (now: number) => {
      const elapsed = (now - startTimeRef.current) / 1000;
      // uIntro progress [0.0 -> 1.0] over INTRO_SECONDS (2.4s)
      const uIntro = Math.min(1, elapsed / INTRO_SECONDS);

      // Run decoding glitch loop at ~20Hz (matching shader floor(uGlyphTime * 20.0))
      if (now - lastTickTimeRef.current >= TICK_INTERVAL_MS || uIntro >= 1) {
        lastTickTimeRef.current = now;

        const nextStates = [...TARGET_WORD].map((targetChar, i) => {
          // Horizontal span coordinate x in [-1, 1], center K is 0
          const center = (TARGET_WORD.length - 1) / 2; // index 3
          const x = (i - center) / center;

          // Parabolic horizon order: arch = -0.17 - 0.2 * x * x
          // Center reaches edge first (lowest order), outer letters follow
          const order = 0.15 + 0.55 * (x * x);

          // Reveal factor from shader:
          // float reveal = clamp((uIntro * 1.45 - order) / 0.45, 0.0, 1.0);
          // reveal = reveal * reveal * (3.0 - 2.0 * reveal);
          const rawReveal = Math.min(1, Math.max(0, (uIntro * 1.45 - order) / 0.45));
          const reveal = rawReveal * rawReveal * (3.0 - 2.0 * rawReveal);

          // Decode factor: active glitch probability
          const decode = Math.max(0, 1.0 - reveal);

          const isLocked = reveal >= 0.98 || uIntro >= 1;

          let displayChar = targetChar;
          if (!isLocked) {
            // Glitch with probability proportional to decode factor (exact shader logic)
            if (Math.random() < decode * 1.25) {
              const randIdx = 1 + Math.floor(Math.random() * (ASCII_GLYPHS.length - 1));
              displayChar = ASCII_GLYPHS[randIdx];
            } else {
              displayChar = Math.random() > 0.4 ? targetChar : ASCII_GLYPHS[Math.floor(Math.random() * ASCII_GLYPHS.length)];
            }
          }

          // Luminance spike / glow when reveal wave sweeps through
          const waveGlow = Math.exp(-Math.pow((reveal - 0.7) / 0.25, 2));

          return {
            char: displayChar,
            reveal,
            locked: isLocked,
            glow: waveGlow,
          };
        });

        setLettersState(nextStates);
      }

      if (uIntro < 1) {
        animFrameRef.current = requestAnimationFrame(tick);
      } else {
        // Final locked state
        setLettersState(
          [...TARGET_WORD].map((char) => ({
            char,
            reveal: 1,
            locked: true,
            glow: 0,
          }))
        );
        setIsFullyRevealed(true);
      }
    };

    animFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [isInView]);

  // Interactive letter hover glitch (scrambles with ASCII glyphs and restores)
  const handleLetterHover = (index: number) => {
    if (!isFullyRevealed) return;
    setLettersState((prev) => {
      const copy = [...prev];
      copy[index] = {
        ...copy[index],
        char: ASCII_GLYPHS[1 + Math.floor(Math.random() * (ASCII_GLYPHS.length - 1))],
        glow: 0.8,
      };
      return copy;
    });

    setTimeout(() => {
      setLettersState((prev) => {
        const copy = [...prev];
        copy[index] = {
          ...copy[index],
          char: TARGET_WORD[index],
          glow: 0,
        };
        return copy;
      });
    }, 280);
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        minHeight: '85vh',
        background: '#070706',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'none',
        padding: 'var(--space-4xl) var(--space-lg)',
      }}
    >
      {/* ─── 1. Background React Bits <GradientASCII /> Canvas (Full Page Bleed) ─ */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 1,
          opacity: 0.95,
        }}
      >
        <GradientASCII
          colors={['#070706', '#2b1002', '#f54e00', '#ffa66d', '#38bdf8']}
          shape="horizon"
          characters=" =+xX0S8#@"
          cellSize={16}
          density={0.82}
          glow={0.38}
          gradientOpacity={0.92}
          glyphOpacity={0.88}
          flow={0.65}
          speed={0.9}
          mouseInteraction={true}
          clickEffect="wave"
          intro={true}
          lightMode={false}
        />
      </div>

      {/* Top & bottom dark fade vignettes */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '140px',
          background: 'linear-gradient(180deg, #070706 0%, transparent 100%)',
          zIndex: 2,
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: '160px',
          background: 'linear-gradient(0deg, #070706 0%, transparent 100%)',
          zIndex: 2,
          pointerEvents: 'none',
        }}
      />

      {/* ─── 2. Center Content Layer: Ultra-Bold "TASKAIR" Typography ────── */}
      <div
        style={{
          position: 'relative',
          zIndex: 3,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          width: '100%',
          maxWidth: '1440px',
          padding: '0 var(--space-md)',
          pointerEvents: 'none',
        }}
      >
        {/* Top Status Pill Badge */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: 'rgba(18, 18, 17, 0.85)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: '1px solid rgba(245, 78, 0, 0.35)',
            padding: '6px 18px',
            borderRadius: '9999px',
            marginBottom: 'var(--space-lg)',
            boxShadow: '0 0 30px rgba(245, 78, 0, 0.18)',
            transition: 'opacity 0.6s ease',
            opacity: isInView ? 1 : 0,
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: '#f54e00',
              boxShadow: '0 0 12px #f54e00',
              display: 'inline-block',
            }}
          />
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
              fontWeight: 600,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: '#f5f4ef',
            }}
          >
            Zero-Knowledge Cryptographic Task Vault
          </span>
        </div>

        {/* ─── NATIVE VECTOR SVG TYPOGRAPHY: 100% VISIBLE & SHARP IN EVERY BROWSER ─── */}
        <div
          style={{
            width: '100%',
            maxWidth: '1360px',
            pointerEvents: 'auto',
          }}
        >
          <svg
            viewBox="0 0 1200 230"
            style={{
              width: '100%',
              height: 'auto',
              overflow: 'visible',
              display: 'block',
              filter: 'drop-shadow(0 15px 35px rgba(0,0,0,0.85))',
            }}
            aria-label="TASKAIR"
          >
            <defs>
              {/* Native Vector Gradients for Letter Glyph Fills (Never render as rectangular blocks) */}
              <linearGradient id="taskairSilverGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="15%" stopColor="#ffffff" />
                <stop offset="65%" stopColor="#dedbd2" />
                <stop offset="100%" stopColor="#8c8980" />
              </linearGradient>

              <linearGradient id="taskairOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="15%" stopColor="#ffffff" />
                <stop offset="70%" stopColor="#ff5d14" />
                <stop offset="100%" stopColor="#c83e00" />
              </linearGradient>

              <linearGradient id="taskairScrambleGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ff9f68" />
                <stop offset="100%" stopColor="#38bdf8" />
              </linearGradient>

              {/* Luminous Glow Filters */}
              <filter id="taskairGlowOrange" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="8" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <filter id="taskairGlowSilver" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Render 7 Individual Letters with Exact Horizon Parabolic Offsets */}
            <text
              x="50%"
              y="160"
              textAnchor="middle"
              fontSize="182"
              fontWeight="900"
              fontFamily="'Inter', system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
              letterSpacing="0.09em"
              style={{
                userSelect: 'none',
              }}
            >
              {lettersState.map((item, index) => {
                const isOrange = index >= 4; // 'A', 'I', 'R' Cursor Orange Accent
                const fillUrl = !item.locked
                  ? 'url(#taskairScrambleGrad)'
                  : isOrange
                  ? 'url(#taskairOrangeGrad)'
                  : 'url(#taskairSilverGrad)';

                const opacity = 0.15 + 0.85 * item.reveal;
                const filter = item.locked
                  ? isOrange
                    ? 'url(#taskairGlowOrange)'
                    : 'url(#taskairGlowSilver)'
                  : undefined;

                return (
                  <tspan
                    key={index}
                    fill={fillUrl}
                    opacity={opacity}
                    filter={filter}
                    onMouseEnter={() => handleLetterHover(index)}
                    style={{
                      cursor: 'pointer',
                      transition: item.locked ? 'opacity 0.25s ease' : 'none',
                    }}
                  >
                    {item.char}
                  </tspan>
                );
              })}
            </text>
          </svg>
        </div>

        {/* Bottom Subtitle / Monospaced spec banner */}
        <p
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'clamp(12px, 1.4vw, 15px)',
            color: 'rgba(245, 244, 239, 0.65)',
            letterSpacing: '0.12em',
            margin: 'var(--space-xl) 0 0',
            maxWidth: '680px',
            lineHeight: 1.6,
            textTransform: 'uppercase',
            transition: 'opacity 0.6s ease',
            opacity: isInView ? 1 : 0,
          }}
        >
          Terminal-Native · CRDT Vector Clocks · Model Context Protocol
        </p>
      </div>
    </div>
  );
}
