import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Reveal from '../components/Reveal';
import FileStack from '../components/FileStack';
import { Loader } from '../components/Loader';
import { AuthFields, useAuthForm } from './useAuthForm';
import {
  AlertCircle, Check, CheckCircle2, FileImage, Layers, Lock,
  ShieldCheck, Sparkle, Star, Zap,
} from '../components/icons';

function scorePassword(password) {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 12) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

const STRENGTH = [
  { label: 'Too short', color: '#FF1744' },
  { label: 'Weak', color: '#FF6B4A' },
  { label: 'Fair', color: '#FBBF24' },
  { label: 'Good', color: '#19D9FF' },
  { label: 'Strong', color: '#20E3A2' },
];

export default function SignUp() {
  const location = useLocation();
  const form = useAuthForm('signup');

  useEffect(() => {
    document.title = 'Sign Up — NorthStar';
  }, []);

  const password = form.fields.password || '';
  const confirmPassword = form.fields.confirmPassword || '';
  const score = scorePassword(password);
  const strength = STRENGTH[score];

  // Live requirement checks
  const reqMinLen = password.length >= 12;
  const reqCases = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const reqNumOrSym = /\d/.test(password) || /[^A-Za-z0-9]/.test(password);
  const reqMatch = confirmPassword.length > 0 && password === confirmPassword;

  return (
    <div className="auth-cinematic-scene">
      <div className="auth-cinematic-grid">
        <div className="auth-showcase">
          <FileStack />
        </div>
        <div className="auth-card-column">
          <Reveal delay={80}>
            <div>
              <div className="auth-3d-card glass-panel">
                <div className="auth-brand-badge-wrap">
                  <img src="/logo-128.png" alt="NorthStar" width="86" height="86" />
                </div>

                {/* Segmented Mode Switcher */}
                <div className="auth-mode-pill" role="tablist" aria-label="Authentication mode">
                  <Link
                    to="/signin"
                    state={location.state}
                    className="auth-mode-tab"
                    role="tab"
                    aria-selected="false"
                  >
                    Sign In
                  </Link>
                  <span className="auth-mode-tab active" role="tab" aria-selected="true">
                    Create Account
                  </span>
                </div>

                <div className="auth-head">
                  <h1 className="auth-title">Create Account</h1>
                  <p className="auth-sub">Free, secure, and takes fifteen seconds.</p>
                </div>

                {form.formError && (
                  <div className="form-alert form-alert--error mb-20" role="alert">
                    <AlertCircle />
                    <span>{form.formError}</span>
                  </div>
                )}

                <form className="form" onSubmit={form.submit} noValidate>
                  <AuthFields
                    fields={form.fields}
                    errors={form.errors}
                    onChange={form.onChange}
                    showPassword={form.showPassword}
                    onTogglePassword={form.togglePassword}
                    busy={form.busy}
                    mode="signup"
                  />

                  {/* 4-Stage Neon Password Strength Bar */}
                  {password && (
                    <div className="auth-strength-box" aria-live="polite">
                      <div className="auth-strength-row">
                        <span className="auth-strength-label">Security strength:</span>
                        <span
                          className="auth-strength-value"
                          style={{ color: strength.color }}
                        >
                          {strength.label}
                        </span>
                      </div>
                      <div className="auth-strength-meter">
                        {[0, 1, 2, 3].map((stepIdx) => {
                          const active = score >= stepIdx + 1;
                          return (
                            <div
                              key={stepIdx}
                              className={`auth-strength-step ${active ? 'active' : ''}`}
                              style={{
                                backgroundColor: active ? strength.color : undefined,
                                boxShadow: active ? `0 0 10px ${strength.color}` : undefined,
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Live Password Requirements Checklist */}
                  <div className="auth-req-box">
                    <div className={`auth-req-item ${reqMinLen ? 'met' : ''}`}>
                      <span className="auth-req-icon">{reqMinLen ? <Check /> : '•'}</span>
                      <span>8+ characters</span>
                    </div>
                    <div className={`auth-req-item ${reqCases ? 'met' : ''}`}>
                      <span className="auth-req-icon">{reqCases ? <Check /> : '•'}</span>
                      <span>Uppercase &amp; lowercase</span>
                    </div>
                    <div className={`auth-req-item ${reqNumOrSym ? 'met' : ''}`}>
                      <span className="auth-req-icon">{reqNumOrSym ? <Check /> : '•'}</span>
                      <span>Number or symbol</span>
                    </div>
                  </div>

                  {/* Confirm Password Field */}
                  <div className="field">
                    <label className="label" htmlFor="auth-confirm">
                      Confirm Password<span className="req" aria-hidden="true">*</span>
                    </label>
                    <div className="input-wrap">
                      <span className="input-icon" aria-hidden="true">
                        <Lock />
                      </span>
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
                          style={{ color: reqMatch ? '#20E3A2' : '#FF1744' }}
                          title={reqMatch ? 'Passwords match' : 'Passwords do not match'}
                        >
                          {reqMatch ? <CheckCircle2 /> : <AlertCircle />}
                        </span>
                      )}
                    </div>
                    {form.errors.confirmPassword && (
                      <p className="field-error" id="err-confirm">
                        <AlertCircle /> {form.errors.confirmPassword}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="galaxy-btn-primary auth-submit-btn"
                    disabled={form.busy || form.authLoading}
                  >
                    {form.busy ? <Loader text="Creating account…" /> : 'Create Free Account →'}
                  </button>

                  <p className="form-foot center">
                    Already have an account?{' '}
                    <Link className="link-cyan" to="/signin" state={location.state}>
                      Sign In
                    </Link>
                  </p>
                </form>

                <div className="auth-security-foot">
                  <ShieldCheck style={{ width: 15, height: 15, color: '#19D9FF', flexShrink: 0 }} />
                  <span>
                    Passwords are encrypted with bcrypt. We never store plain text.
                  </span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </div>
  );
}
