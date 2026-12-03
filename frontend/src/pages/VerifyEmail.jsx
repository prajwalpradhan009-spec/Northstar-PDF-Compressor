import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import Reveal from '../components/Reveal';
import { Loader } from '../components/Loader';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { peekReturnPath } from '../lib/pendingSettings';
import { AlertCircle, CheckCircle2, Mail, ShieldCheck } from '../components/icons';

export default function VerifyEmail() {
  const [query] = useSearchParams();
  const { hash } = useLocation();
  const params = hash ? new URLSearchParams(hash.slice(1)) : query;
  const verificationRequest = useRef(null);
  const { verifyEmail, resendVerification, isAuthenticated, user } = useAuth();
  const { success, error } = useToast();

  const token = params.get('token') || '';
  const initialEmail = params.get('email') || user?.email || '';

  const [status, setStatus] = useState(token ? 'verifying' : 'idle'); // verifying | verified | invalid | idle
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendUntil, setResendUntil] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const returnPath = peekReturnPath();

  useEffect(() => {
    document.title = 'Verify Email — NorthStar';
  }, []);

  useEffect(() => {
    if (!resendUntil) return undefined;
    const timer = window.setInterval(() => {
      setCooldownSeconds(Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000)));
    }, 250);
    return () => window.clearInterval(timer);
  }, [resendUntil]);

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;

    setStatus('verifying');
    if (verificationRequest.current?.token !== token) {
      verificationRequest.current = { token, promise: verifyEmail({ token }) };
    }
    verificationRequest.current.promise
      .then((data) => {
        if (cancelled) return;
        setStatus('verified');
        setMessage(data?.message || 'Email verified successfully.');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('invalid');
        setMessage(err?.message || 'This verification link is invalid or has expired.');
      });

    return () => {
      cancelled = true;
    };
  }, [token, verifyEmail]);

  const handleResend = async (event) => {
    event.preventDefault();
    if (resending || cooldownSeconds > 0) return;
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      error('Enter your email address first.');
      return;
    }
    setResending(true);
    setResendMessage('');
    try {
      const data = await resendVerification({ email: normalized });
      const msg = data?.message || 'If an unverified account exists, a verification email may be sent.';
      setResendMessage(msg);
      const until = Date.now() + 60 * 1000;
      setResendUntil(until);
      setCooldownSeconds(60);
    } catch (err) {
      error(err?.message || 'Could not send verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="sky-auth-scene">
      <Reveal delay={60}>
        <div className="sky-auth-card sky-auth-card--wide">
          <div className="sky-auth-logo">
            <img src="/logo-128.png" alt="NorthStar" width={64} height={64} />
          </div>

          <div className="sky-auth-head">
            <h1 className="sky-auth-title">Email verification</h1>
            <p className="sky-auth-sub">
              {status === 'verifying' && 'Checking your verification link…'}
              {status === 'verified' && 'Your email address is confirmed.'}
              {status === 'invalid' && 'This verification link could not be used.'}
              {status === 'idle' && 'Verify your email address before processing files.'}
            </p>
          </div>

          {status === 'verifying' && (
            <div className="center" style={{ padding: '24px 0' }}>
              <Loader size="lg" text="Verifying email…" />
            </div>
          )}

          {status === 'verified' && (
            <>
              <div className="sky-alert sky-alert--success" role="status">
                <CheckCircle2 size={16} />
                <span>{message}</span>
              </div>
              <div className="sky-auth-form">
                <Link
                  className="sky-auth-submit"
                  style={{ textDecoration: 'none' }}
                  to={isAuthenticated ? (returnPath || '/dashboard') : '/signin'}
                  state={returnPath ? { from: returnPath } : undefined}
                >
                  {isAuthenticated
                    ? (returnPath ? 'Return to tool →' : 'Go to Dashboard →')
                    : 'Sign In to Continue →'}
                </Link>
              </div>
            </>
          )}

          {status === 'invalid' && (
            <div className="sky-alert sky-alert--error" role="alert">
              <AlertCircle size={16} />
              <span>{message}</span>
            </div>
          )}

          {resendMessage && (
            <div className="sky-alert sky-alert--success" role="status">
              <CheckCircle2 size={16} />
              <span>{resendMessage}</span>
            </div>
          )}

          {status !== 'verified' && status !== 'verifying' && (
            <form className="sky-auth-form" onSubmit={handleResend} noValidate>
              <div className="field">
                <label className="label" htmlFor="verify-email-input">Email address</label>
                <div className="input-wrap">
                  <span className="input-icon" aria-hidden="true"><Mail /></span>
                  <input
                    id="verify-email-input"
                    type="email"
                    className="glass-input"
                    placeholder="you@example.com"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={resending || cooldownSeconds > 0}
                    required
                  />
                </div>
              </div>
              <button type="submit" className="sky-auth-submit" disabled={resending || cooldownSeconds > 0}>
                {resending
                  ? <Loader text="Sending link…" />
                  : cooldownSeconds > 0 ? `Resend link in ${cooldownSeconds}s` : 'Resend Verification Link →'}
              </button>
              <p className="sky-auth-foot">
                Already verified?{' '}
                <Link className="sky-link" to="/signin" state={returnPath ? { from: returnPath } : undefined}>
                  Sign In
                </Link>
              </p>
            </form>
          )}

          <div className="sky-auth-security">
            <ShieldCheck size={14} />
            <span>Verification links are single-use and expire after 24 hours.</span>
          </div>
        </div>
      </Reveal>
    </div>
  );
}
