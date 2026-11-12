import React, { useEffect, useId, useRef, useState } from 'react';
import { navigate } from 'astro:transitions/client';
import GradientASCII from './GradientASCII.jsx';
import { supabase } from '../lib/supabase';
import { deriveAccountKeys } from '../lib/crypto';
import { clearVaultSession, setVaultSession } from '../lib/vaultSession';
import {
  evaluatePasswordStrength,
  getSafeRedirectPath,
  isValidEmailFormat,
} from '../lib/authHelpers';
import '../styles/auth.css';

export type AuthMode = 'login' | 'register';

interface AuthSplitExperienceProps {
  initialMode?: AuthMode;
}

interface BannerState {
  type: 'error' | 'success';
  text: string;
}

interface FieldErrors {
  email?: string;
  password?: string;
  confirmPassword?: string;
}

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  autoComplete: string;
  placeholder: string;
  visible: boolean;
  onToggleVisible: () => void;
  onChange: (next: string) => void;
  onBlur?: () => void;
  error?: string;
  validHint?: string;
  disabled?: boolean;
  labelAction?: React.ReactNode;
}

const ZIPHRO_ASCII_COLORS = ['#070706', '#240d03', '#f54e00', '#ff8f47', '#ffd6ba'];

function getSafeRedirectUrl(): string {
  if (typeof window === 'undefined') return '/dashboard';
  return getSafeRedirectPath(window.location.search);
}

function EyeIcon({ visible }: { visible: boolean }) {
  if (visible) {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function PasswordField({
  id,
  label,
  value,
  autoComplete,
  placeholder,
  visible,
  onToggleVisible,
  onChange,
  onBlur,
  error,
  validHint,
  disabled,
  labelAction,
}: PasswordFieldProps) {
  const describedById = error ? `${id}-error` : validHint ? `${id}-valid` : undefined;

  return (
    <div className="auth-field">
      <div className="auth-label-row">
        <label className="auth-label" htmlFor={id}>
          {label}
        </label>
        {labelAction}
      </div>

      <div className="auth-input-wrap">
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          autoComplete={autoComplete}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedById}
          className={`auth-input has-toggle${error ? ' has-error' : ''}`}
          required
        />
        <button
          type="button"
          className="auth-eye-btn"
          onClick={onToggleVisible}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          disabled={disabled}
        >
          <EyeIcon visible={visible} />
        </button>
      </div>

      {error && (
        <p id={`${id}-error`} className="auth-field-error" role="status">
          {error}
        </p>
      )}
      {!error && validHint && (
        <p id={`${id}-valid`} className="auth-field-valid">
          {validHint}
        </p>
      )}
    </div>
  );
}

export default function AuthSplitExperience({ initialMode = 'login' }: AuthSplitExperienceProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean; confirmPassword?: boolean }>({});
  const [submittedAttempt, setSubmittedAttempt] = useState(false);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [enableAsciiShader, setEnableAsciiShader] = useState(false);

  const isSubmittingRef = useRef(false);
  const formStartId = useId();
  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const desktopQuery = window.matchMedia('(min-width: 768px)');
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateAsciiPreference = () => {
      setEnableAsciiShader(desktopQuery.matches && !motionQuery.matches);
    };

    updateAsciiPreference();
    desktopQuery.addEventListener('change', updateAsciiPreference);
    motionQuery.addEventListener('change', updateAsciiPreference);
    return () => {
      desktopQuery.removeEventListener('change', updateAsciiPreference);
      motionQuery.removeEventListener('change', updateAsciiPreference);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const urlError = params.get('error');
    const urlErrorDesc = params.get('error_description');
    if (urlError || urlErrorDesc) {
      setBanner({ type: 'error', text: urlErrorDesc || urlError || 'Authentication failed.' });
    }

    let active = true;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || isSubmittingRef.current) return;
      const onAuthPage = window.location.pathname === '/login' || window.location.pathname === '/register';
      if (event === 'SIGNED_IN' && session && onAuthPage) {
        navigate(getSafeRedirectUrl());
      }
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  function switchMode(nextMode: AuthMode) {
    if (nextMode === mode || isSubmitting) return;
    setMode(nextMode);
    setBanner(null);
    setShowForgotHelp(false);
    setSubmittedAttempt(false);
    setTouched({});
    setConfirmPassword('');
    setShowConfirmPassword(false);

    if (typeof window !== 'undefined') {
      const targetPath = nextMode === 'login' ? '/login' : '/register';
      document.title = nextMode === 'login' ? 'Sign In — Ziphro' : 'Create Account — Ziphro';
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath + window.location.search);
      }
    }
  }

  function computeFieldErrors(): FieldErrors {
    const errors: FieldErrors = {};
    const showEmail = Boolean(touched.email || submittedAttempt);
    const showPasswordErr = Boolean(touched.password || submittedAttempt);
    const showConfirmErr = Boolean(touched.confirmPassword || submittedAttempt || (mode === 'register' && confirmPassword.length > 0));

    if (showEmail) {
      if (!email.trim()) {
        errors.email = 'Please enter your email address.';
      } else if (!isValidEmailFormat(email)) {
        errors.email = 'Please enter a valid email address.';
      }
    }

    if (showPasswordErr) {
      if (!password) {
        errors.password = 'Please enter your password.';
      } else if (mode === 'register' && password.length < 8) {
        errors.password = 'Password must be at least 8 characters.';
      }
    }

    if (mode === 'register' && showConfirmErr) {
      if (!confirmPassword && submittedAttempt) {
        errors.confirmPassword = 'Please confirm your password.';
      } else if (confirmPassword && password !== confirmPassword) {
        errors.confirmPassword = 'Passwords do not match.';
      }
    }

    return errors;
  }

  const fieldErrors = computeFieldErrors();
  const strength = evaluatePasswordStrength(password);
  const confirmMatchHint =
    mode === 'register' && password.length >= 8 && confirmPassword.length > 0 && password === confirmPassword
      ? 'Passwords match.'
      : undefined;

  async function handleLogin(cleanEmail: string, rawPassword: string) {
    clearVaultSession({ broadcast: false });

    const { authSecret } = await deriveAccountKeys(rawPassword, cleanEmail);
    let res = await supabase.auth.signInWithPassword({ email: cleanEmail, password: authSecret });

    // Transparent v1 -> v2 authSecret upgrade for legacy accounts
    if (res.error && (res.error.message.includes('Invalid login credentials') || !res.data.session)) {
      const legacyRes = await supabase.auth.signInWithPassword({ email: cleanEmail, password: rawPassword });
      if (!legacyRes.error && legacyRes.data.session) {
        await supabase.auth.updateUser({ password: authSecret });
        res = legacyRes;
      }
    }

    if (res.error || !res.data.session) {
      throw res.error || new Error('Incorrect email or password. Please try again.');
    }

    // Unlock non-extractable RAM CryptoKey before navigating
    await setVaultSession(res.data.session.user.id, rawPassword);
    setPassword('');
    setConfirmPassword('');
    await navigate(getSafeRedirectUrl(), { history: 'replace' });
  }

  async function handleRegister(cleanEmail: string, rawPassword: string) {
    clearVaultSession({ broadcast: false });

    // Flag tells /dashboard onboarding that user just registered (no password stored)
    sessionStorage.setItem('ziphro_just_registered', 'true');
    const { authSecret } = await deriveAccountKeys(rawPassword, cleanEmail);
    const { data, error } = await supabase.auth.signUp({ email: cleanEmail, password: authSecret });

    if (error) {
      sessionStorage.removeItem('ziphro_just_registered');
      throw error;
    }

    if (data.session) {
      await setVaultSession(data.session.user.id, rawPassword);
      setPassword('');
      setConfirmPassword('');
      await navigate(getSafeRedirectUrl(), { history: 'replace' });
      return;
    }

    setPassword('');
    setConfirmPassword('');
    setBanner({
      type: 'success',
      text: 'Account created! Please check your email to confirm your address, then sign in.',
    });
    window.setTimeout(() => {
      switchMode('login');
    }, 1500);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmittedAttempt(true);
    setBanner(null);

    const cleanEmail = email.trim();
    const emailInvalid = !cleanEmail || !isValidEmailFormat(cleanEmail);
    const passwordInvalid = !password || (mode === 'register' && password.length < 8);
    const confirmInvalid = mode === 'register' && password !== confirmPassword;

    if (emailInvalid || passwordInvalid || confirmInvalid) {
      if (emailInvalid) emailInputRef.current?.focus();
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      if (mode === 'login') {
        await handleLogin(cleanEmail, password);
      } else {
        await handleRegister(cleanEmail, password);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
      setBanner({ type: 'error', text: msg });
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div className="auth-split-shell">
      {/* ── Left Panel: Brand Identity + Interactive Gradient ASCII Backdrop ── */}
      <aside className="auth-brand-panel" aria-label="Ziphro workspace overview">
        <div className="auth-ascii-fallback-dots" aria-hidden="true" />
        {enableAsciiShader && (
          <div className="auth-ascii-stage" aria-hidden="true">
            <GradientASCII
              colors={ZIPHRO_ASCII_COLORS}
              shape="rise"
              characters=" .:-=+*#%@"
              cellSize={16}
              density={0.85}
              glyphOpacity={1}
              glow={0.25}
              softness={0.52}
              scale={1.15}
              flow={0.52}
              speed={0.85}
              gradientOpacity={0.58}
              grain={0.07}
              mouseInteraction={true}
              clickEffect="wave"
              intro={true}
            />
          </div>
        )}
        <div className="auth-ascii-scrim" aria-hidden="true" />

        <div className="auth-brand-content">
          <div className="auth-brand-topbar">
            <a href="/" className="auth-home-link">
              <span className="auth-home-back-arrow" aria-hidden="true">←</span>
              <span>Back to home</span>
            </a>

            <span className="auth-workspace-pill">
              <span className="auth-workspace-dot" aria-hidden="true" />
              Private Workspace
            </span>
          </div>

          <div className="auth-brand-hero">
            <div className="auth-ascii-logo-box">
              <img
                src="/logo.png"
                alt="Ziphro"
                width={1072}
                height={336}
                decoding="async"
                className="auth-ascii-logo-img"
              />
            </div>

            <div className="auth-brand-copy">
              <p className="auth-brand-eyebrow">ENCRYPTED BY DESIGN</p>
              <p className="auth-brand-desc">
                One calm, private workspace that keeps all your tasks synced across your browser, terminal, and AI agents.
              </p>
            </div>

            <ul className="auth-feature-list">
              <li className="auth-feature-item">
                <span className="auth-feature-icon" aria-hidden="true">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                </span>
                <span>Tasks lock on your device before syncing</span>
              </li>
              <li className="auth-feature-item">
                <span className="auth-feature-icon" aria-hidden="true">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="4 17 10 11 4 5" />
                    <line x1="12" y1="19" x2="20" y2="19" />
                  </svg>
                </span>
                <span>Seamless across Web, CLI, and MCP tools</span>
              </li>
              <li className="auth-feature-item">
                <span className="auth-feature-icon" aria-hidden="true">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                </span>
                <span>Your password never leaves your device</span>
              </li>
            </ul>
          </div>

          <div className="auth-brand-foot">ZIPHRO · ZERO-KNOWLEDGE TASK WORKSPACE</div>
        </div>
      </aside>

      {/* ── Right Panel: Authentication Form ── */}
      <section className="auth-form-panel" aria-labelledby={`${formStartId}-heading`}>
        <div className="auth-card">
          <div className="auth-mode-switch" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-mode-tab${mode === 'login' ? ' is-active' : ''}`}
              onClick={() => switchMode('login')}
              disabled={isSubmitting}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-mode-tab${mode === 'register' ? ' is-active' : ''}`}
              onClick={() => switchMode('register')}
              disabled={isSubmitting}
            >
              Create Account
            </button>
          </div>

          <div className="auth-mode-header" key={mode}>
            <h1 id={`${formStartId}-heading`} className="auth-heading">
              Bring all your tasks together
            </h1>
            <p className="auth-subcopy">
              {mode === 'login'
                ? 'Welcome back. Sign in to unlock your workspace.'
                : 'Create your free account to organize and protect your tasks.'}
            </p>
          </div>

          {banner && (
            <div
              className={`auth-banner ${banner.type === 'error' ? 'auth-banner-error' : 'auth-banner-success'}`}
              role="alert"
            >
              <span>{banner.text}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="auth-field">
              <label className="auth-label" htmlFor={`${formStartId}-email`}>
                Email address
              </label>
              <input
                ref={emailInputRef}
                id={`${formStartId}-email`}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                disabled={isSubmitting}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? `${formStartId}-email-error` : undefined}
                className={`auth-input${fieldErrors.email ? ' has-error' : ''}`}
                required
              />
              {fieldErrors.email && (
                <p id={`${formStartId}-email-error`} className="auth-field-error" role="status">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div>
              <PasswordField
                id={`${formStartId}-password`}
                label="Password"
                value={password}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'login' ? 'Enter your password' : 'At least 8 characters'}
                visible={showPassword}
                onToggleVisible={() => setShowPassword((prev) => !prev)}
                onChange={setPassword}
                onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                error={fieldErrors.password}
                disabled={isSubmitting}
                labelAction={
                  mode === 'login' ? (
                    <button
                      type="button"
                      className="auth-link-subtle"
                      aria-expanded={showForgotHelp}
                      aria-controls={`${formStartId}-forgot-help`}
                      onClick={() => setShowForgotHelp((prev) => !prev)}
                    >
                      Forgot password?
                    </button>
                  ) : null
                }
              />

              {mode === 'login' && showForgotHelp && (
                <div id={`${formStartId}-forgot-help`} className="auth-forgot-card" role="region" aria-label="Password recovery help">
                  <p className="auth-forgot-title">Why there isn't a password reset email</p>
                  <p className="auth-forgot-body">
                    Your password locks and scrambles your tasks directly on your device, so Ziphro never keeps a copy of it and cannot email a reset link.
                  </p>
                  <ul className="auth-forgot-tips">
                    <li>Check your browser's saved passwords or password manager.</li>
                    <li>Check another device where you're already signed in.</li>
                  </ul>
                  <div className="auth-forgot-actions">
                    <button
                      type="button"
                      className="auth-forgot-dismiss"
                      onClick={() => setShowForgotHelp(false)}
                    >
                      Got it
                    </button>
                    <button
                      type="button"
                      className="auth-forgot-create"
                      onClick={() => switchMode('register')}
                    >
                      Start a new account →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {mode === 'register' && (
              <div className="auth-signup-stack">
                {password.length > 0 && (
                  <div className="auth-strength-block" aria-live="polite">
                    <div className="auth-strength-bars" aria-hidden="true">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`auth-strength-seg${strength.level >= step ? ` ${strength.toneClass}` : ''}`}
                        />
                      ))}
                    </div>
                    <div className="auth-strength-meta">
                      <span>Password strength: {strength.label}</span>
                      <span>8+ chars, letters &amp; numbers</span>
                    </div>
                  </div>
                )}

                <PasswordField
                  id={`${formStartId}-confirm-password`}
                  label="Confirm password"
                  value={confirmPassword}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  visible={showConfirmPassword}
                  onToggleVisible={() => setShowConfirmPassword((prev) => !prev)}
                  onChange={setConfirmPassword}
                  onBlur={() => setTouched((prev) => ({ ...prev, confirmPassword: true }))}
                  error={fieldErrors.confirmPassword}
                  validHint={confirmMatchHint}
                  disabled={isSubmitting}
                />

                <p className="auth-signup-note">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginTop: '1px', color: 'var(--color-primary-active)' }}>
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span>
                    Save your password somewhere safe — we can't reset it for you by email because it locks your private tasks.
                  </span>
                </p>
              </div>
            )}

            <button
              type="submit"
              className="btn-primary auth-submit-btn"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? mode === 'login'
                  ? 'Signing in…'
                  : 'Creating account…'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>

          <div className="auth-card-footer">
            <p className="auth-switch-prompt">
              {mode === 'login' ? 'New to Ziphro? ' : 'Already have an account? '}
              <button
                type="button"
                className="auth-switch-btn"
                onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                disabled={isSubmitting}
              >
                {mode === 'login' ? 'Create an account' : 'Sign in'}
              </button>
            </p>
            <p className="auth-privacy-foot">
              Protected with local browser encryption · Automatically locks when closed
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

