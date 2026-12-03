import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Reveal from '../components/Reveal';
import { Loader } from '../components/Loader';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AuthFields, useAuthForm } from './useAuthForm';
import { AlertCircle, Check, CheckCircle2, Lock, ShieldCheck } from '../components/icons';

function scorePassword(pw) {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 12) s += 2;
  else if (pw.length >= 8) s += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s += 1;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s += 1;
  return s;
}

const STRENGTH = [
  { label: 'Too short', color: '#B42318' },
  { label: 'Weak',      color: '#D97706' },
  { label: 'Fair',      color: '#CA8A04' },
  { label: 'Good',      color: '#2458D3' },
  { label: 'Strong',    color: '#13754A' },
];

export default function SignUp() {
  const location = useLocation();
  const form = useAuthForm('signup');
  const { resendVerification } = useAuth();
  const { error } = useToast();
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendUntil, setResendUntil] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (!form.signupNotice?.email) return;
    const until = Date.now() + 60 * 1000;
    setResendUntil(until);
    setCooldownSeconds(60);
  }, [form.signupNotice?.email]);

  useEffect(() => {
    if (!resendUntil) return undefined;
    const timer = window.setInterval(() => {
      setCooldownSeconds(Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000)));
    }, 250);
    return () => window.clearInterval(timer);
  }, [resendUntil]);

  useEffect(() => {
    document.title = 'Sign Up — NorthStar';
  }, []);

  const password = form.fields.password || '';
  const confirmPassword = form.fields.confirmPassword || '';
  const score = scorePassword(password);
  const strength = STRENGTH[score];

  const reqMinLen = password.length >= 12;
  const reqCases = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const reqNumOrSym = /\d/.test(password) || /[^A-Za-z0-9]/.test(password);
  const reqMatch = confirmPassword.length > 0 && password === confirmPassword;

  const handleResend = async () => {
    if (resending || cooldownSeconds > 0 || !form.signupNotice?.email) return;
    setResending(true);
    setResendMessage('');
    try {
      const data = await resendVerification({ email: form.signupNotice.email });
      setResendMessage(data?.message || 'If an unverified account exists, a verification email may be sent.');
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

          <div className="sky-auth-tabs" role="tablist" aria-label="Authentication mode">
            <Link to="/signin" state={location.state} className="sky-auth-tab" role="tab" aria-selected="false">
              Sign In
            </Link>
            <span className="sky-auth-tab sky-auth-tab--active" role="tab" aria-selected="true">
              Create Account
            </span>
          </div>

          <div className="sky-auth-head">
            <h1 className="sky-auth-title">
              {form.signupNotice ? 'Verify your email' : 'Create your account'}
            </h1>
            <p className="sky-auth-sub">
              {form.signupNotice
                ? `Sign in with ${form.signupNotice.email} after verifying your address.`
                : 'Free, secure, and takes fifteen seconds.'}
            </p>
          </div>

          {form.signupNotice ? (
            <div className="sky-auth-form">
              <div className="sky-alert" role="status">
                <ShieldCheck size={16} />
                <span>{form.signupNotice.message}</span>
              </div>
              {resendMessage && (
                <div className="sky-alert sky-alert--success" role="status">
                  <CheckCircle2 size={16} />
                  <span>{resendMessage}</span>
                </div>
              )}
              <Link
                to="/signin"
                state={{ ...location.state, registeredEmail: form.signupNotice.email }}
                className="sky-auth-submit"
                style={{ textDecoration: 'none' }}
              >
                Continue to Sign In →
              </Link>
              <button
                type="button"
                className="glass-button glass-button--ghost mt-12"
                onClick={handleResend}
                disabled={resending || cooldownSeconds > 0}
              >
                {resending
                  ? <Loader text="Resending…" />
                  : cooldownSeconds > 0 ? `Resend verification email in ${cooldownSeconds}s` : 'Resend verification email'}
              </button>
            </div>
          ) : (
            <>
              {form.formError && (
                <div className="sky-alert sky-alert--error" role="alert">
                  <AlertCircle size={16} />
                  <span>{form.formError}</span>
                </div>
              )}

              <form className="sky-auth-form" onSubmit={form.submit} noValidate>
                <AuthFields
                  fields={form.fields}
                  errors={form.errors}
                  onChange={form.onChange}
                  showPassword={form.showPassword}
                  onTogglePassword={form.togglePassword}
                  busy={form.busy}
                  mode="signup"
                />

                {password && (
                  <div className="sky-strength-box" aria-live="polite">
                    <div className="sky-strength-row">
                      <span>Strength:</span>
                      <span style={{ color: strength.color, fontWeight: 650 }}>{strength.label}</span>
                    </div>
                    <div className="sky-strength-meter">
                      {[0, 1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="sky-strength-step"
                          style={{
                            background: score >= i + 1 ? strength.color : 'rgba(0,0,0,0.1)',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div className="sky-reqs">
                  {[
                    [reqMinLen, '12+ characters (passphrases welcome)'],
                    [reqCases, 'Uppercase & lowercase recommended'],
                    [reqNumOrSym, 'Number or symbol recommended'],
                  ].map(([met, label]) => (
                    <div key={label} className={`sky-req-item ${met ? 'sky-req-item--met' : ''}`}>
                      <span className="sky-req-icon">{met ? <Check size={12} /> : '·'}</span>
                      <span>{label}</span>
                    </div>
                  ))}
                </div>

                <div className="field">
                  <label className="label" htmlFor="auth-confirm">
                    Confirm Password<span className="req" aria-hidden="true">*</span>
                  </label>
                  <div className="input-wrap">
                    <span className="input-icon" aria-hidden="true"><Lock /></span>
                    <input
                      id="auth-confirm"
                      name="confirmPassword"
                      type={form.showPassword ? 'text' : 'password'}
                      className="glass-input"
                      placeholder="Repeat your password"
                      autoComplete="new-password"
                      value={form.fields.confirmPassword}
                      onChange={form.onChange}
                      disabled={form.busy}
                      aria-invalid={Boolean(form.errors.confirmPassword)}
                      aria-describedby={form.errors.confirmPassword ? 'err-confirm' : undefined}
                      required
                    />
                    {confirmPassword && (
                      <span
                        className="input-match-badge"
                        style={{ color: reqMatch ? '#13754A' : '#B42318' }}
                        title={reqMatch ? 'Passwords match' : 'Passwords do not match'}
                      >
                        {reqMatch ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                      </span>
                    )}
                  </div>
                  {form.errors.confirmPassword && (
                    <p className="field-error" id="err-confirm">
                      <AlertCircle /> {form.errors.confirmPassword}
                    </p>
                  )}
                </div>

                <div className="field">
                  <label className="check-row text-sm" style={{ color: 'var(--text-soft, #465460)' }}>
                    <input
                      type="checkbox"
                      name="acceptedTerms"
                      checked={form.fields.acceptedTerms}
                      onChange={form.onChange}
                      disabled={form.busy}
                      aria-invalid={Boolean(form.errors.acceptedTerms)}
                      aria-describedby={form.errors.acceptedTerms ? 'err-terms' : undefined}
                      required
                    />
                    <span>
                      I acknowledge the <Link className="sky-link" to="/privacy">Privacy Policy</Link> and{' '}
                      <Link className="sky-link" to="/terms">Terms</Link>.
                    </span>
                  </label>
                  {form.errors.acceptedTerms && (
                    <p className="field-error" id="err-terms">
                      <AlertCircle /> {form.errors.acceptedTerms}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="sky-auth-submit"
                  disabled={form.busy || form.authLoading}
                >
                  {form.busy ? <Loader text="Creating account…" /> : 'Create Free Account →'}
                </button>

                <p className="sky-auth-foot">
                  Already have an account?{' '}
                  <Link className="sky-link" to="/signin" state={location.state}>Sign In</Link>
                </p>
              </form>
            </>
          )}

          <div className="sky-auth-security">
            <ShieldCheck size={14} />
            <span>Passwords are hashed with bcrypt. We never store plain text.</span>
          </div>
        </div>
      </Reveal>
    </div>
  );
}
