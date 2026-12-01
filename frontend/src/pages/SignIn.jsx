import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Reveal from '../components/Reveal';
import { Loader } from '../components/Loader';
import { AuthFields, useAuthForm } from './useAuthForm';
import { AlertCircle, CheckCircle2, Lock, ShieldCheck } from '../components/icons';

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
    <div className="sky-auth-scene">
      <Reveal delay={60}>
        <div className="sky-auth-card">
          <div className="sky-auth-logo">
            <img src="/logo-128.png" alt="NorthStar" width={64} height={64} />
          </div>

          <div className="sky-auth-tabs" role="tablist" aria-label="Authentication mode">
            <span className="sky-auth-tab sky-auth-tab--active" role="tab" aria-selected="true">Sign In</span>
            <Link to="/signup" state={location.state} className="sky-auth-tab" role="tab" aria-selected="false">
              Create Account
            </Link>
          </div>

          <div className="sky-auth-head">
            <h1 className="sky-auth-title">Welcome back</h1>
            <p className="sky-auth-sub">Enter your credentials to access your workspace.</p>
          </div>

          {registeredEmail && (
            <div className="sky-alert sky-alert--success" role="status">
              <CheckCircle2 size={16} />
              <span>Account created! You can sign in as <strong>{registeredEmail}</strong>.</span>
            </div>
          )}
          {passwordReset && (
            <div className="sky-alert sky-alert--success" role="status">
              <CheckCircle2 size={16} />
              <span>Password reset successfully. Sign in with your new password.</span>
            </div>
          )}
          {requiredFor && (
            <div className="sky-alert" role="status">
              <Lock size={16} />
              <span>
                You need a verified account to use {requiredFor}. Sign in below, or{' '}
                <Link className="sky-link" to="/signup" state={location.state}>create a free account</Link>.
              </span>
            </div>
          )}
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
              mode="signin"
            />

            <div className="row-between" style={{ margin: '2px 0 10px' }}>
              <label className="check-row text-sm" style={{ color: 'var(--text-soft, #465460)' }}>
                <input
                  type="checkbox"
                  name="rememberMe"
                  checked={form.fields.rememberMe}
                  onChange={form.onChange}
                  disabled={form.busy}
                />
                <span>Keep me signed in</span>
              </label>
              <Link className="sky-link text-sm" to="/forgot-password" state={{ email: form.fields.email }}>
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              className="sky-auth-submit"
              disabled={form.busy || form.authLoading}
            >
              {form.busy ? <Loader text="Signing in…" /> : 'Sign In →'}
            </button>

            <p className="sky-auth-foot">
              Don&apos;t have an account?{' '}
              <Link className="sky-link" to="/signup" state={location.state}>Sign Up Free</Link>
            </p>
          </form>

          <div className="sky-auth-security">
            <ShieldCheck size={14} />
            <span>Sessions use secure HttpOnly cookies. Passwords hashed with bcrypt.</span>
          </div>
        </div>
      </Reveal>
    </div>
  );
}
