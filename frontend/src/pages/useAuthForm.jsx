import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { consumeReturnPath, saveReturnPath } from '../lib/pendingSettings';
import { AlertCircle, Eye, EyeOff, Lock, Mail, User } from '../components/icons';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Shared email + password fields, so signin and signup stay in sync. */
export function AuthFields({ fields, errors, onChange, showPassword, onTogglePassword, busy, mode }) {
  return (
    <>
      {mode === 'signup' && (
        <div className="field">
          <label className="label" htmlFor="auth-name">
            Full Name <span className="text-dim" style={{ fontWeight: 400 }}>(optional)</span>
          </label>
          <div className="input-wrap">
            <span className="input-icon" aria-hidden="true">
              <User style={{ width: 17, height: 17 }} />
            </span>
            <input
              id="auth-name"
              name="name"
              type="text"
              className="glass-input"
              placeholder="Ada Lovelace"
              autoComplete="name"
              value={fields.name}
              onChange={onChange}
              disabled={busy}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'err-name' : undefined}
            />
          </div>
          {errors.name && (
            <p className="field-error" id="err-name">
              <AlertCircle /> {errors.name}
            </p>
          )}
        </div>
      )}

      <div className="field">
        <label className="label" htmlFor="auth-email">
          Email<span className="req" aria-hidden="true">*</span>
        </label>
        <div className="input-wrap">
          <span className="input-icon" aria-hidden="true">
            <Mail />
          </span>
          <input
            id="auth-email"
            name="email"
            type="email"
            className="glass-input"
            placeholder="you@example.com"
            autoComplete="email"
            inputMode="email"
            value={fields.email}
            onChange={onChange}
            disabled={busy}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'err-email' : undefined}
            required
          />
        </div>
        {errors.email && (
          <p className="field-error" id="err-email">
            <AlertCircle /> {errors.email}
          </p>
        )}
      </div>

      <div className="field">
        <label className="label" htmlFor="auth-password">
          Password<span className="req" aria-hidden="true">*</span>
        </label>
        <div className="input-wrap">
          <span className="input-icon" aria-hidden="true">
            <Lock />
          </span>
          <input
            id="auth-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            className="glass-input"
            placeholder={mode === 'signup' ? 'At least 12 characters or passphrase' : '••••••••••••'}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            value={fields.password}
            onChange={onChange}
            disabled={busy}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'err-password' : undefined}
            required
          />
          <button
            type="button"
            className="reveal-btn"
            onClick={onTogglePassword}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
          >
            {showPassword ? <EyeOff /> : <Eye />}
          </button>
        </div>
        {errors.password && (
          <p className="field-error" id="err-password">
            <AlertCircle /> {errors.password}
          </p>
        )}
      </div>
    </>
  );
}

export function useAuthForm(mode) {
  const { signin, signup, loading: authLoading } = useAuth();
  const { success, error } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const initialEmail = location.state?.registeredEmail || location.state?.email || '';
  const [fields, setFields] = useState({
    name: '',
    email: initialEmail,
    password: '',
    confirmPassword: '',
    acceptedTerms: false,
    rememberMe: false,
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [signupNotice, setSignupNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (location.state?.from) saveReturnPath(location.state.from);
  }, [location.state?.from]);

  useEffect(() => {
    if (location.state?.registeredEmail) {
      setFields((curr) => ({ ...curr, email: location.state.registeredEmail }));
    }
  }, [location.state?.registeredEmail]);

  const onChange = (event) => {
    const { name, value, type, checked } = event.target;
    const nextValue = type === 'checkbox' ? checked : value;
    setFields((current) => ({ ...current, [name]: nextValue }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
    if (formError) setFormError('');
  };

  const validate = () => {
    const next = {};

    if (mode === 'signup') {
      const name = fields.name.trim();
      if (name && name.length < 2) next.name = 'Full name must be at least 2 characters.';
      if (!fields.acceptedTerms) {
        next.acceptedTerms = 'Please acknowledge the Privacy Policy and Terms.';
      }
    }

    const email = fields.email.trim();
    if (!email) next.email = 'Email is required.';
    else if (!EMAIL_RE.test(email)) next.email = 'Please enter a valid email address.';

    if (!fields.password) next.password = 'Password is required.';
    else if (mode === 'signup') {
      if (fields.password.length < 12) next.password = 'Password must be at least 12 characters.';
      else if (fields.password.length > 200) next.password = 'Password must be 200 characters or fewer.';
    }

    if (mode === 'signup') {
      if (!fields.confirmPassword) next.confirmPassword = 'Please confirm your password.';
      else if (fields.confirmPassword !== fields.password) next.confirmPassword = 'Passwords do not match.';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy || authLoading) return;
    if (!validate()) return;

    setBusy(true);
    setFormError('');

    try {
      if (mode === 'signup') {
        const data = await signup({
          name: fields.name.trim(),
          email: fields.email.trim(),
          password: fields.password,
          confirmPassword: fields.confirmPassword,
          acceptedTerms: fields.acceptedTerms,
        });
        setSignupNotice({
          email: fields.email.trim(),
          emailSent: Boolean(data?.emailSent),
          message: data?.message || 'Account created. Verify your email to continue.',
        });
        success(data?.message || 'Account created successfully.');
      } else {
        const data = await signin({
          email: fields.email.trim(),
          password: fields.password,
          rememberMe: fields.rememberMe,
        });
        success(data?.message || 'Welcome back!');
        const destination = location.state?.from || consumeReturnPath('/dashboard');
        navigate(destination, { replace: true });
      }
    } catch (err) {
      if (err?.details && typeof err.details === 'object') {
        setErrors((current) => ({ ...current, ...err.details }));
      }
      setFormError(err?.message || 'Something went wrong. Please try again.');
      error(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const togglePassword = () => setShowPassword((value) => !value);

  return {
    fields,
    errors,
    formError,
    signupNotice,
    busy,
    authLoading,
    showPassword,
    onChange,
    submit,
    togglePassword,
  };
}
