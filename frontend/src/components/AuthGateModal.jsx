import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { auth } from '../lib/api';
import GlassModal from './GlassModal';
import { Loader } from './Loader';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { saveReturnPath } from '../lib/pendingSettings';
import {
  AlertCircle, CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldCheck, User,
} from './icons';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Same-page sign-in / sign-up / email-verification gate.
 *
 * Keeps the user's chosen files in memory and settings intact when they sign
 * in right on the tool page. If they choose to leave for password reset or
 * email verification, `saveReturnPath` ensures they return to this tool.
 */
export default function AuthGateModal({ open, onClose, toolName, onAuthorized }) {
  const {
    user, isAuthenticated, isVerified, signin, signup, resendVerification, refreshUserStrict,
  } = useAuth();
  const { success, error } = useToast();
  const location = useLocation();

  const [tab, setTab] = useState('signin'); // 'signin' | 'signup' | 'verify'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [resendUntil, setResendUntil] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const completedVerification = useRef(false);

  const currentPath = `${location.pathname}${location.search}`;

  useEffect(() => {
    if (!open) return;
    saveReturnPath(currentPath);
    setFormError('');
    setNotice('');
    if (isAuthenticated && !isVerified) {
      setTab('verify');
      if (user?.email) setEmail(user.email);
    } else if (!isAuthenticated) {
      setTab((curr) => (curr === 'verify' ? 'signin' : curr));
    }
  }, [open, isAuthenticated, isVerified, user?.email, currentPath]);

  useEffect(() => {
    if (!resendUntil) return undefined;
    const timer = window.setInterval(() => {
      setCooldownSeconds(Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000)));
    }, 250);
    return () => window.clearInterval(timer);
  }, [resendUntil]);

  useEffect(() => {
    if (!open) {
      completedVerification.current = false;
      return;
    }
    if (isAuthenticated && isVerified && !completedVerification.current) {
      completedVerification.current = true;
      onClose?.();
      onAuthorized?.();
    }
  }, [open, isAuthenticated, isVerified, onClose, onAuthorized]);

  const startResendCooldown = () => {
    const until = Date.now() + RESEND_COOLDOWN_SECONDS * 1000;
    setResendUntil(until);
    setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
  };

  const handleLeaveForRoute = () => {
    saveReturnPath(currentPath);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setFormError('');
    setNotice('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setFormError('Password is required.');
      return;
    }

    if (tab === 'signup') {
      if (password.length < 12) {
        setFormError('Password must be at least 12 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Passwords do not match.');
        return;
      }
      if (!acceptedTerms) {
        setFormError('Please acknowledge the Privacy Policy and Terms.');
        return;
      }
    }

    setBusy(true);
    try {
      if (tab === 'signin') {
        const data = await signin({ email: trimmedEmail, password, rememberMe });
        if (data?.user?.emailVerified) {
          success('Signed in. Continuing with your files…');
          // The effect resumes the tool once its render sees the verified session.
        } else {
          setTab('verify');
          setNotice('Signed in. Please verify your email address before processing files.');
        }
      } else {
        saveReturnPath(currentPath);
        const data = await signup({
          name: name.trim(),
          email: trimmedEmail,
          password,
          confirmPassword,
          acceptedTerms,
        });
        setTab('verify');
        setNotice(data.message);
        startResendCooldown();
      }
    } catch (err) {
      setFormError(err?.message || 'Authentication failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    if (resending || cooldownSeconds > 0) return;
    const targetEmail = (user?.email || email).trim().toLowerCase();
    if (!targetEmail) {
      setFormError('Enter your email address to resend the verification link.');
      return;
    }
    setResending(true);
    setFormError('');
    setNotice('');
    try {
      saveReturnPath(currentPath);
      const data = isAuthenticated
        ? await auth.resendOwnVerification()
        : await resendVerification({ email: targetEmail });
      setNotice(data?.message || 'If an unverified account exists, a verification email may be sent.');
      startResendCooldown();
    } catch (err) {
      if (err?.status === 429 || err?.status === 503) startResendCooldown();
      setFormError(err?.message || 'Could not resend verification email.');
      error(err?.message || 'Could not resend verification email.');
    } finally {
      setResending(false);
    }
  };

  const handleCheckVerified = async () => {
    setBusy(true);
    setFormError('');
    try {
      const updated = await refreshUserStrict();
      if (updated?.emailVerified) {
        success('Email verified! Continuing…');
      } else {
        setFormError('Your email is not verified yet. Open the link in your inbox, then try again.');
      }
    } catch (err) {
      setFormError(err?.message || 'Could not refresh your verification status. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassModal open={open} onClose={onClose} labelledBy="auth-gate-title">
      <div className="auth-gate-body">
        <p className="studio-kicker" style={{ marginBottom: 8 }}>
          <span className="kicker-rule" /> ACCOUNT REQUIRED TO PROCESS
        </p>
        <h2 id="auth-gate-title" style={{ fontSize: '1.35rem', marginBottom: 6 }}>
          {tab === 'verify'
            ? 'Verify your email'
            : `Continue to ${toolName || 'this tool'}`}
        </h2>
        <p className="text-soft text-sm" style={{ marginBottom: 18 }}>
          {tab === 'verify'
            ? 'Email verification is required before uploading, processing or downloading files.'
            : 'Your selected files and settings stay ready on this page while you sign in.'}
        </p>

        {tab !== 'verify' && (
          <div className="seg mb-20" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'signin'}
              className={`seg-btn${tab === 'signin' ? ' active' : ''}`}
              onClick={() => { setTab('signin'); setFormError(''); setNotice(''); }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'signup'}
              className={`seg-btn${tab === 'signup' ? ' active' : ''}`}
              onClick={() => { setTab('signup'); setFormError(''); setNotice(''); }}
            >
              Create Account
            </button>
          </div>
        )}

        {notice && (
          <div className="form-alert form-alert--success mb-14" role="status">
            <CheckCircle2 />
            <span>{notice}</span>
          </div>
        )}

        {formError && (
          <div className="form-alert form-alert--error mb-14" role="alert">
            <AlertCircle />
            <span>{formError}</span>
          </div>
        )}

        {tab === 'verify' ? (
          <div className="form">
            <div className="note mb-14">
              <ShieldCheck style={{ width: 16, height: 16, flexShrink: 0 }} />
              <span>
                Verification is required for <strong>{user?.email || email || 'your email'}</strong>. Use the latest link in your inbox.
                Open that link, then click below (or sign in after verifying).
              </span>
            </div>

            <div className="action-row" style={{ justifyContent: 'flex-start', marginTop: 8 }}>
              {isAuthenticated ? (
                <button type="button" className="glass-button" onClick={handleCheckVerified} disabled={busy}>
                  {busy ? <Loader text="Checking…" /> : "I've verified — continue"}
                </button>
              ) : (
                <button
                  type="button"
                  className="glass-button"
                  onClick={() => { setTab('signin'); setFormError(''); }}
                >
                  Sign In now
                </button>
              )}
              <button
                type="button"
                className="glass-button glass-button--ghost"
                onClick={handleResend}
                disabled={resending || cooldownSeconds > 0}
              >
                {resending
                  ? <Loader text="Sending…" />
                  : cooldownSeconds > 0 ? `Resend email in ${cooldownSeconds}s` : 'Resend email'}
              </button>
            </div>
          </div>
        ) : (
          <form className="form" onSubmit={handleSubmit} noValidate>
            {tab === 'signup' && (
              <div className="field">
                <label className="label" htmlFor="gate-name">Name (optional)</label>
                <div className="input-wrap">
                  <span className="input-icon" aria-hidden="true"><User /></span>
                  <input
                    id="gate-name"
                    type="text"
                    className="glass-input"
                    placeholder="Ada Lovelace"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={busy}
                  />
                </div>
              </div>
            )}

            <div className="field">
              <label className="label" htmlFor="gate-email">Email</label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true"><Mail /></span>
                <input
                  id="gate-email"
                  type="email"
                  className="glass-input"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  required
                />
              </div>
            </div>

            <div className="field">
              <label className="label" htmlFor="gate-password">Password</label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true"><Lock /></span>
                <input
                  id="gate-password"
                  type={showPassword ? 'text' : 'password'}
                  className="glass-input"
                  placeholder={tab === 'signup' ? 'At least 12 characters' : '••••••••••••'}
                  autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={busy}
                  required
                />
                <button
                  type="button"
                  className="reveal-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </div>

            {tab === 'signup' && (
              <>
                <div className="field">
                  <label className="label" htmlFor="gate-confirm">Confirm Password</label>
                  <div className="input-wrap">
                    <span className="input-icon" aria-hidden="true"><Lock /></span>
                    <input
                      id="gate-confirm"
                      type={showPassword ? 'text' : 'password'}
                      className="glass-input"
                      placeholder="Repeat your password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      disabled={busy}
                      required
                    />
                  </div>
                </div>
                <label className="check-row text-sm">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    disabled={busy}
                  />
                  <span>
                    I acknowledge the <Link className="link" to="/privacy" onClick={handleLeaveForRoute}>Privacy Policy</Link> and{' '}
                    <Link className="link" to="/terms" onClick={handleLeaveForRoute}>Terms</Link>.
                  </span>
                </label>
              </>
            )}

            {tab === 'signin' && (
              <div className="row-between" style={{ marginBottom: 8 }}>
                <label className="check-row text-sm">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={busy}
                  />
                  <span>Keep me signed in</span>
                </label>
                <Link className="link text-sm" to="/forgot-password" state={{ email, from: currentPath }} onClick={handleLeaveForRoute}>
                  Forgot password?
                </Link>
              </div>
            )}

            <button type="submit" className="glass-button glass-button--block mt-12" disabled={busy}>
              {busy
                ? <Loader text={tab === 'signin' ? 'Signing in…' : 'Creating account…'} />
                : tab === 'signin' ? 'Sign In & Continue' : 'Create Account'}
            </button>
          </form>
        )}
      </div>
    </GlassModal>
  );
}
