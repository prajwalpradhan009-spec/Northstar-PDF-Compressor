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

export default function SignIn() {
  const location = useLocation();
  const form = useAuthForm('signin');

  useEffect(() => {
    document.title = 'Sign In — NorthStar';
  }, []);

  const registeredEmail = location.state?.registeredEmail;
  const passwordReset = location.state?.passwordReset;
  const requiredFor = location.state?.requiredFor;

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
                  <span className="auth-mode-tab active" role="tab" aria-selected="true">
                    Sign In
                  </span>
                  <Link
                    to="/signup"
                    state={location.state}
                    className="auth-mode-tab"
                    role="tab"
                    aria-selected="false"
                  >
                    Create Account
                  </Link>
                </div>

                <div className="auth-head">
                  <h1 className="auth-title">Welcome Back</h1>
                  <p className="auth-sub">Enter your credentials to access your workspace.</p>
                </div>

                {registeredEmail && (
                  <div className="form-alert form-alert--success mb-20" role="status">
                    <CheckCircle2 />
                    <span>
                      Account created successfully. You can sign in now as <strong>{registeredEmail}</strong>.
                    </span>
                  </div>
                )}

                {passwordReset && (
                  <div className="form-alert form-alert--success mb-20" role="status">
                    <CheckCircle2 />
                    <span>Your password has been reset. Sign in with your new password.</span>
                  </div>
                )}

                {requiredFor && (
                  <div className="form-alert mb-20" role="status">
                    <Lock />
                    <span>
                      You need an account to use {requiredFor}. Sign in below, or{' '}
                      <Link className="link-cyan" to="/signup" state={location.state}>
                        create a free account
                      </Link>
                      .
                    </span>
                  </div>
                )}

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
                    mode="signin"
                  />

                  <div className="auth-forgot-row">
                    <Link className="link-cyan" to="/forgot-password" state={{ email: form.fields.email }}>
                      Forgot password?
                    </Link>
                  </div>

                  <button
                    type="submit"
                    className="galaxy-btn-primary auth-submit-btn"
                    disabled={form.busy || form.authLoading}
                  >
                    {form.busy ? <Loader text="Signing in…" /> : 'Sign In to Workspace →'}
                  </button>

                  <p className="form-foot center">
                    Don&apos;t have an account?{' '}
                    <Link className="link-cyan" to="/signup" state={location.state}>
                      Sign Up Free
                    </Link>
                  </p>
                </form>

                <div className="auth-security-foot">
                  <ShieldCheck style={{ width: 15, height: 15, color: '#19D9FF', flexShrink: 0 }} />
                  <span>
                    Sessions use secure HttpOnly cookies. Passwords hashed with bcrypt.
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
