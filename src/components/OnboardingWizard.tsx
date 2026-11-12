import { useState, useEffect } from 'react';
import { navigate } from 'astro:transitions/client';
import { supabase } from '../lib/supabase';
import { encryptVaultPayload } from '../lib/vaultClient';
import { requestCrossTabVaultSession, setVaultSession } from '../lib/vaultSession';
import type { Task, TaskBundle } from '../lib/types';

export default function OnboardingWizard() {
  const [step, setStep] = useState(1);
  const [masterPassword, setMasterPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [hasPasswordInSession, setHasPasswordInSession] = useState(false);
  const [vaultCryptoKey, setVaultCryptoKey] = useState<CryptoKey | null>(null);

  // Task details
  const [taskDescription, setTaskDescription] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [taskTag, setTaskTag] = useState('');
  const [savingTask, setSavingTask] = useState(false);

  // Setup choice
  const [setupChoice, setSetupChoice] = useState<'web' | 'cli'>('web');

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!active || !session) return;
      const ramSession = await requestCrossTabVaultSession(session.user.id);
      if (active && ramSession?.cryptoKey) {
        setVaultCryptoKey(ramSession.cryptoKey);
        setHasPasswordInSession(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleNextStep = () => {
    setStep(prev => prev + 1);
  };

  const handlePrevStep = () => {
    setStep(prev => prev - 1);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (masterPassword.length < 12) {
      setPasswordError('Master password must be at least 12 characters.');
      return;
    }
    if (masterPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      navigate('/login', { history: 'replace' });
      return;
    }

    // Derive non-extractable CryptoKey strictly in RAM and clear plaintext form state immediately
    const ramSession = await setVaultSession(session.user.id, masterPassword);
    setVaultCryptoKey(ramSession.cryptoKey);
    setHasPasswordInSession(true);
    setMasterPassword('');
    setConfirmPassword('');
    setPasswordError('');
    handleNextStep();
  };

  const handleCreateFirstTask = async () => {
    if (!taskDescription.trim()) {
      // User can skip adding a task
      handleNextStep();
      return;
    }

    setSavingTask(true);

    try {
      const sessionRes = await supabase.auth.getSession();
      const session = sessionRes.data.session;
      if (!session) {
        navigate('/login', { history: 'replace' });
        return;
      }

      const activeKey = vaultCryptoKey ?? (await requestCrossTabVaultSession(session.user.id))?.cryptoKey;
      if (!activeKey) {
        alert('Security session lost. Please configure your master password in Step 2.');
        setStep(2);
        setSavingTask(false);
        return;
      }

      const newTask: Task = {
        id: crypto.randomUUID(),
        description: taskDescription.trim(),
        priority: taskPriority,
        status: 'pending',
        tags: taskTag.trim() ? [taskTag.trim()] : ['inbox'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        device_id: 'web',
        vector_clock: { 'web': 1 }
      };

      const bundle: TaskBundle = {
        tasks: [newTask],
        schema_version: '2',
        exported_at: new Date().toISOString()
      };

      const plaintext = JSON.stringify(bundle);
      const { blob, payloadHash } = await encryptVaultPayload({
        plaintext,
        userId: session.user.id,
        cryptoKey: activeKey,
        revision: 1,
      });

      // Ensure device is registered
      let deviceId = localStorage.getItem(`ziphro_web_device_id_${session.user.id}`);
      if (!deviceId) {
        deviceId = 'web_' + crypto.randomUUID().replace(/-/g, '');
        localStorage.setItem(`ziphro_web_device_id_${session.user.id}`, deviceId);
      }

      const res = await fetch('/api/v1/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          encrypted_blob: blob,
          checksum: payloadHash,
          device_id: deviceId
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || `HTTP ${res.status}`);
      }

      handleNextStep();
    } catch (err: any) {
      console.error(err);
      alert(`Failed to save task: ${err.message}. Moving to next step.`);
      handleNextStep();
    } finally {
      setSavingTask(false);
    }
  };

  const handleCompleteOnboarding = () => {
    // Clear registration flag and navigate via ClientRouter so RAM CryptoKey persists
    sessionStorage.removeItem('ziphro_just_registered');
    navigate('/dashboard', { history: 'replace' });
  };

  return (
    <div style={{
      maxWidth: '560px',
      margin: '40px auto',
      background: 'var(--color-canvas)',
      border: '1px solid var(--color-hairline)',
      borderRadius: 'var(--rounded-lg)',
      boxShadow: 'var(--shadow-l5)',
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
    }}>
      {/* Progress header */}
      <div style={{
        background: 'var(--color-canvas-soft-2)',
        borderBottom: '1px solid var(--color-hairline)',
        padding: '16px 24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-ink)' }}>Ziphro Onboarding</span>
          <span style={{ fontSize: '11px', color: 'var(--color-mute)', background: 'var(--color-canvas)', padding: '2px 8px', borderRadius: '999px', border: '1px solid var(--color-hairline)' }}>Step {step} of 4</span>
        </div>
        <div style={{ display: 'flex', gap: '4px' }}>
          {[1, 2, 3, 4].map(s => (
            <div
              key={s}
              style={{
                width: '16px',
                height: '4px',
                borderRadius: '999px',
                background: s <= step ? 'var(--color-primary)' : 'var(--color-hairline)',
                transition: 'background 0.3s ease'
              }}
            />
          ))}
        </div>
      </div>

      {/* Main step container */}
      <div style={{ padding: '32px 24px', flex: 1 }}>
        {step === 1 && (
          <div className="anim-fade-up">
            <div style={{
              width: '64px',
              height: '64px',
              borderRadius: 'var(--rounded-md)',
              background: 'linear-gradient(135deg, #0070f3, #7928ca)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '28px',
              color: 'white',
              marginBottom: '24px',
            }}>
              ✦
            </div>
            <h1 style={{ fontSize: '24px', fontWeight: 600, letterSpacing: '-0.8px', color: 'var(--color-ink)', marginBottom: '12px' }}>
              Welcome to Ziphro
            </h1>
            <p style={{ fontSize: '14px', color: 'var(--color-body)', lineHeight: '1.6', marginBottom: '24px' }}>
              Ziphro is a zero-knowledge task manager engineered for security-conscious developers. All your boards are encrypted client-side using standard AES-256-GCM. 
            </p>
            
            <div style={{
              background: 'var(--color-canvas-soft)',
              border: '1px solid var(--color-hairline)',
              borderRadius: 'var(--rounded-md)',
              padding: '16px',
              marginBottom: '32px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <span style={{ fontSize: '16px' }}>🔒</span>
                <span style={{ fontSize: '13px', color: 'var(--color-ink)', fontWeight: 500 }}>Zero-Knowledge Local Encryption</span>
              </div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <span style={{ fontSize: '16px' }}>💻</span>
                <span style={{ fontSize: '13px', color: 'var(--color-ink)', fontWeight: 500 }}>Powerful, Developer-Focused CLI</span>
              </div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <span style={{ fontSize: '16px' }}>🔄</span>
                <span style={{ fontSize: '13px', color: 'var(--color-ink)', fontWeight: 500 }}>Secure Synchronization & Offline Access</span>
              </div>
            </div>

            <button onClick={handleNextStep} className="btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
              Get Started
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="anim-fade-up">
            <h2 style={{ fontSize: '20px', fontWeight: 600, color: 'var(--color-ink)', marginBottom: '8px' }}>
              Securing Your Space
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-mute)', lineHeight: '1.5', marginBottom: '24px' }}>
              We use a master password to encrypt your tasks. If you lose this password, your data is lost forever.
            </p>

            {hasPasswordInSession ? (
              <div style={{ textAlign: 'center', padding: '32px 16px' }}>
                <div style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  background: 'var(--color-warning-soft)',
                  color: '#ab570a',
                  border: '1px solid rgba(245,166,35,0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '20px',
                  margin: '0 auto 16px'
                }}>
                  🛡️
                </div>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-ink)', marginBottom: '8px' }}>
                  Encryption Active
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--color-body)', lineHeight: '1.5', marginBottom: '32px', maxWidth: '320px', margin: '0 auto 32px' }}>
                  Your workspace is configured with the master password you set during registration. Keep this password safe.
                </p>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <button onClick={handlePrevStep} className="btn-secondary" style={{ flex: 1, justifyContent: 'center' }}>Back</button>
                  <button onClick={handleNextStep} className="btn-primary" style={{ flex: 1, justifyContent: 'center' }}>Continue</button>
                </div>
              </div>
            ) : (
              <form onSubmit={handlePasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label className="caption-mono" style={{ display: 'block', textTransform: 'uppercase', color: 'var(--color-mute)', marginBottom: '6px' }}>
                    Create Master Password
                  </label>
                  <input
                    type="password"
                    className="form-input"
                    placeholder="Min. 12 characters"
                    value={masterPassword}
                    onChange={(e) => setMasterPassword(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="caption-mono" style={{ display: 'block', textTransform: 'uppercase', color: 'var(--color-mute)', marginBottom: '6px' }}>
                    Confirm Master Password
                  </label>
                  <input
                    type="password"
                    className="form-input"
                    placeholder="Repeat master password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
                {passwordError && (
                  <p style={{ fontSize: '12px', color: 'var(--color-error)' }}>{passwordError}</p>
                )}
                <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                  <button type="button" onClick={handlePrevStep} className="btn-secondary" style={{ flex: 1, justifyContent: 'center' }}>Back</button>
                  <button type="submit" className="btn-primary" style={{ flex: 1, justifyContent: 'center' }}>Set Password</button>
                </div>
              </form>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="anim-fade-up">
            <h2 style={{ fontSize: '20px', fontWeight: 600, color: 'var(--color-ink)', marginBottom: '8px' }}>
              What are you working on today?
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-mute)', lineHeight: '1.5', marginBottom: '24px' }}>
              Add your first task to see the dashboard in action. You can always edit or skip this step.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '32px' }}>
              <div>
                <label className="caption-mono" style={{ display: 'block', textTransform: 'uppercase', color: 'var(--color-mute)', marginBottom: '6px' }}>
                  Task Description
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Review the project requirements document"
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label className="caption-mono" style={{ display: 'block', textTransform: 'uppercase', color: 'var(--color-mute)', marginBottom: '6px' }}>
                    Priority
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as any)}
                    className="form-input"
                    style={{ background: 'var(--color-canvas)', cursor: 'pointer' }}
                  >
                    <option value="low">Low Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="high">High Priority</option>
                  </select>
                </div>

                <div>
                  <label className="caption-mono" style={{ display: 'block', textTransform: 'uppercase', color: 'var(--color-mute)', marginBottom: '6px' }}>
                    Tag (Optional)
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. work, dev, core"
                    value={taskTag}
                    onChange={(e) => setTaskTag(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '12px' }}>
              <button disabled={savingTask} onClick={handlePrevStep} className="btn-secondary" style={{ flex: 1, justifyContent: 'center' }}>
                Back
              </button>
              <button disabled={savingTask} onClick={handleCreateFirstTask} className="btn-primary" style={{ flex: 2, justifyContent: 'center' }}>
                {savingTask ? 'Saving...' : taskDescription.trim() ? 'Add Task & Continue' : 'Skip adding task'}
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="anim-fade-up">
            <h2 style={{ fontSize: '20px', fontWeight: 600, color: 'var(--color-ink)', marginBottom: '8px' }}>
              Choose Your Interface
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-mute)', lineHeight: '1.5', marginBottom: '24px' }}>
              Ziphro fits your workflow. Access it inside the browser or manage it from the CLI.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '32px' }}>
              {/* Web option */}
              <div
                onClick={() => setSetupChoice('web')}
                style={{
                  padding: '16px',
                  background: 'var(--color-canvas-soft)',
                  border: `2px solid ${setupChoice === 'web' ? 'var(--color-ink)' : 'var(--color-hairline)'}`,
                  borderRadius: 'var(--rounded-md)',
                  cursor: 'pointer',
                  display: 'flex',
                  gap: '12px',
                  alignItems: 'flex-start',
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ fontSize: '20px' }}>🖥️</div>
                <div>
                  <h3 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-ink)', marginBottom: '4px' }}>Web App Dashboard</h3>
                  <p style={{ fontSize: '12px', color: 'var(--color-body)', lineHeight: '1.4' }}>Use our premium Kanban board with drag-and-drop, quick filters, and interactive widgets.</p>
                </div>
              </div>

              {/* CLI option */}
              <div
                onClick={() => setSetupChoice('cli')}
                style={{
                  padding: '16px',
                  background: 'var(--color-canvas-soft)',
                  border: `2px solid ${setupChoice === 'cli' ? 'var(--color-ink)' : 'var(--color-hairline)'}`,
                  borderRadius: 'var(--rounded-md)',
                  cursor: 'pointer',
                  display: 'flex',
                  gap: '12px',
                  alignItems: 'flex-start',
                  transition: 'all 0.15s ease'
                }}
              >
                <div style={{ fontSize: '20px' }}>💻</div>
                <div>
                  <h3 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-ink)', marginBottom: '4px' }}>CLI Integration</h3>
                  <p style={{ fontSize: '12px', color: 'var(--color-body)', lineHeight: '1.4' }}>Manage your tasks entirely from the terminal. Sync with the cloud using cryptographically secure tokens.</p>
                </div>
              </div>
            </div>

            {setupChoice === 'cli' && (
              <div style={{
                background: 'var(--color-primary)',
                color: 'var(--color-on-primary)',
                padding: '16px',
                borderRadius: 'var(--rounded-md)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                lineHeight: '1.6',
                marginBottom: '32px'
              }}>
                <div style={{ color: 'rgba(255,255,255,0.4)', marginBottom: '4px' }}># Install Ziphro CLI globally</div>
                <div style={{ color: '#00dfd8', marginBottom: '12px' }}>npm install -g ziphro-cli</div>
                <div style={{ color: 'rgba(255,255,255,0.4)', marginBottom: '4px' }}># Sign in and link your local database</div>
                <div style={{ color: '#00dfd8' }}>ziphro login</div>
              </div>
            )}

            <button onClick={handleCompleteOnboarding} className="btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
              Enter Workspace →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
