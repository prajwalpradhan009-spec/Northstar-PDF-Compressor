import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldCheck,
} from '../components/icons';
import { Loader } from '../components/Loader';
import Reveal from '../components/Reveal';
import { auth } from '../lib/api';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_COOLDOWN_SECONDS = 60;

export default function ForgotPassword() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const linkParams = location.hash ? new URLSearchParams(location.hash.slice(1)) : searchParams;
  const linkToken = linkParams.get('token') || '';
  const linkEmail = linkParams.get('email') || '';
  const [step, setStep] = useState(linkToken ? 'password' : 'email');
  const [email, setEmail] = useState(linkEmail || location.state?.email || '');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState(linkToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  const [otpExpiresMinutes, setOtpExpiresMinutes] = useState(10);
  const [resendUntil, setResendUntil] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    document.title = 'Reset Password — NorthStar';
  }, []);

  useEffect(() => {
    if (!linkToken) return;
    setEmail(linkEmail);
    setResetToken(linkToken);
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setFormError('');
    setMessage('');
    setStep('password');
    setSearchParams({}, { replace: true });
  }, [linkToken, linkEmail, setSearchParams]);

  useEffect(() => {
    if (!resendUntil) return undefined;
    const timer = window.setInterval(() => {
      setCooldownSeconds(Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000)));
    }, 250);
    return () => window.clearInterval(timer);
  }, [resendUntil]);

  const startResendCooldown = () => {
    const until = Date.now() + RESEND_COOLDOWN_SECONDS * 1000;
    setResendUntil(until);
    setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError('');
    setMessage('');

    try {
      if (step === 'email') {
        const normalizedEmail = email.trim().toLowerCase();
        if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) {
          throw new Error('Please enter a valid email address.');
        }
        const response = await auth.forgotPassword({ email: normalizedEmail });
        setEmail(normalizedEmail);
        setMessage(response.message);
        setOtpExpiresMinutes(response.expiresInMinutes || 10);
        startResendCooldown();
        setStep('otp');
      } else if (step === 'otp') {
        if (!/^\d{6}$/.test(otp)) throw new Error('Enter the 6-digit code from your email.');
        const response = await auth.verifyOtp({ email: email.trim(), otp });
        setResetToken(response.resetToken);
        setOtp('');
        setStep('password');
      } else if (step === 'password') {
        if (newPassword.length < 12) throw new Error('Password must be at least 12 characters.');
        if (newPassword.length > 200) throw new Error('Password must be 200 characters or fewer.');
        if (newPassword !== confirmPassword) throw new Error('Passwords do not match.');

        await auth.resetPassword({
          email: email.trim(),
          resetToken,
          newPassword,
          confirmPassword,
        });
        setResetToken('');
        setNewPassword('');
        setConfirmPassword('');
        setStep('success');
      }
    } catch (error) {
      setFormError(error?.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const resendOtp = async () => {
    if (busy || cooldownSeconds > 0) return;
    setBusy(true);
    setFormError('');
    setMessage('');
    try {
      const response = await auth.resendOtp({ email: email.trim() });
      setMessage(response.message);
      setOtpExpiresMinutes(response.expiresInMinutes || 10);
      setOtp('');
      startResendCooldown();
    } catch (error) {
      setFormError(error?.message || 'Could not send a new code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const changeEmail = () => {
    setStep('email');
    setOtp('');
    setResetToken('');
    setNewPassword('');
    setConfirmPassword('');
    setMessage('');
    setFormError('');
    setCooldownSeconds(0);
    setResendUntil(0);
  };

  const title = {
    email: 'Forgot Password?',
    otp: 'Verify Your Email',
    password: 'Set New Password',
    success: 'Password Updated',
  }[step];

  const subtitle = {
    email: 'We’ll email you a single-use verification code to reset your password.',
    otp: `If you receive a code, enter the 6 digits for ${email}.`,
    password: 'Choose a new password to complete your reset.',
    success: 'Your password has been changed and previous sessions were signed out.',
  }[step];

  return (
    <div className="sky-auth-scene">
      <Reveal delay={60}>
        <div className="sky-auth-card sky-auth-card--wide">
          <div className="sky-auth-logo">
            <img src="/logo-128.png" alt="NorthStar" width={64} height={64} />
          </div>

          <div className="auth-steps-pill" aria-hidden="true">
            <span className={`step-dot ${step === 'email' ? 'active' : 'done'}`}>1. Email</span>
            <span className="step-arrow">&rarr;</span>
            <span className={`step-dot ${step === 'otp' ? 'active' : step === 'password' || step === 'success' ? 'done' : ''}`}>2. Code</span>
            <span className="step-arrow">&rarr;</span>
            <span className={`step-dot ${step === 'password' ? 'active' : step === 'success' ? 'done' : ''}`}>3. Password</span>
          </div>

          <div className="sky-auth-head">
            <h1 className="sky-auth-title">{title}</h1>
            <p className="sky-auth-sub">{subtitle}</p>
          </div>

          {formError && (
            <div className="sky-alert sky-alert--error" role="alert">
              <AlertCircle size={16} />
              <span>{formError}</span>
            </div>
          )}

          {message && (
            <div className="sky-alert sky-alert--success" role="status">
              <CheckCircle2 size={16} />
              <span>{message}</span>
            </div>
          )}

          {step === 'success' ? (
            <div className="sky-auth-form">
              <button
                type="button"
                className="sky-auth-submit"
                onClick={() => navigate('/signin', { replace: true, state: { passwordReset: true } })}
              >
                Return to Sign In &rarr;
              </button>
            </div>
          ) : (
            <form className="sky-auth-form" onSubmit={submit} noValidate>
              {step === 'email' && (
                <div className="field">
                  <label className="label" htmlFor="reset-email">
                    Email Address<span className="req" aria-hidden="true">*</span>
                  </label>
                  <div className="input-wrap">
                    <span className="input-icon" aria-hidden="true"><Mail /></span>
                    <input
                      id="reset-email"
                      className="glass-input"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        setFormError('');
                      }}
                      disabled={busy}
                      required
                    />
                  </div>
                </div>
              )}

              {step === 'otp' && (
                <>
                  <div className="field">
                    <label className="label" htmlFor="reset-otp">
                      6-Digit Verification Code<span className="req" aria-hidden="true">*</span>
                    </label>
                    <div className="input-wrap">
                      <span className="input-icon" aria-hidden="true"><ShieldCheck /></span>
                      <input
                        id="reset-otp"
                        className="glass-input reset-code-input"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        placeholder="000000"
                        value={otp}
                        onChange={(event) => {
                          setOtp(event.target.value.replace(/\D/g, '').slice(0, 6));
                          setFormError('');
                        }}
                        disabled={busy}
                        required
                      />
                    </div>
                    <p className="text-dim text-sm" style={{ marginTop: 4 }}>
                      The code expires after {otpExpiresMinutes} minutes.
                    </p>
                  </div>

                  <div className="auth-reset-actions">
                    <button
                      type="button"
                      className="sky-link auth-forgot-resend"
                      onClick={resendOtp}
                      disabled={busy || cooldownSeconds > 0}
                    >
                      {cooldownSeconds > 0 ? `Resend code in ${cooldownSeconds}s` : 'Resend code'}
                    </button>
                    <button type="button" className="sky-link auth-forgot-resend" onClick={changeEmail} disabled={busy}>
                      Change email
                    </button>
                  </div>
                </>
              )}

              {step === 'password' && (
                <>
                  <div className="field">
                    <label className="label" htmlFor="reset-password">
                      New Password<span className="req" aria-hidden="true">*</span>
                    </label>
                    <div className="input-wrap">
                      <span className="input-icon" aria-hidden="true"><Lock /></span>
                      <input
                        id="reset-password"
                        className="glass-input"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        minLength={12}
                        maxLength={200}
                        placeholder="At least 12 characters"
                        value={newPassword}
                        onChange={(event) => {
                          setNewPassword(event.target.value);
                          setFormError('');
                        }}
                        disabled={busy}
                        required
                      />
                      <button
                        type="button"
                        className="reveal-btn"
                        onClick={() => setShowPassword((visible) => !visible)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                      >
                        {showPassword ? <EyeOff /> : <Eye />}
                      </button>
                    </div>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="reset-confirm-password">
                      Confirm New Password<span className="req" aria-hidden="true">*</span>
                    </label>
                    <div className="input-wrap">
                      <span className="input-icon" aria-hidden="true"><Lock /></span>
                      <input
                        id="reset-confirm-password"
                        className="glass-input"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        maxLength={200}
                        placeholder="Enter your new password again"
                        value={confirmPassword}
                        onChange={(event) => {
                          setConfirmPassword(event.target.value);
                          setFormError('');
                        }}
                        disabled={busy}
                        required
                      />
                      <button
                        type="button"
                        className="reveal-btn"
                        onClick={() => setShowConfirmPassword((visible) => !visible)}
                        aria-label={showConfirmPassword ? 'Hide confirmation' : 'Show confirmation'}
                        aria-pressed={showConfirmPassword}
                      >
                        {showConfirmPassword ? <EyeOff /> : <Eye />}
                      </button>
                    </div>
                  </div>
                  <button type="button" className="sky-link auth-forgot-resend" onClick={changeEmail} disabled={busy}>
                    Start over &amp; request new code
                  </button>
                </>
              )}

              <button
                type="submit"
                className="sky-auth-submit"
                disabled={busy}
              >
                {busy
                  ? <Loader text={step === 'email' ? 'Sending code…' : step === 'otp' ? 'Verifying code…' : 'Resetting password…'} />
                  : step === 'email' ? 'Send Verification Code →' : step === 'otp' ? 'Verify Code →' : 'Update Password →'}
              </button>

              <p className="sky-auth-foot">
                Remembered your password?{' '}
                <Link className="sky-link" to="/signin">Sign In</Link>
              </p>
            </form>
          )}

          <div className="sky-auth-security">
            <ShieldCheck size={14} />
            <span>Protected by rate limiting &amp; single-use OTP codes.</span>
          </div>
        </div>
      </Reveal>
    </div>
  );
}
