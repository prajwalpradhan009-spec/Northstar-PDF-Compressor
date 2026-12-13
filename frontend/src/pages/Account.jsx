import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Reveal from '../components/Reveal';
import GlassModal from '../components/GlassModal';
import { Loader } from '../components/Loader';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useToast } from '../context/ToastContext';
import { auth as authApi } from '../lib/api';
import { formatDate, initials, relativeTime } from '../lib/format';
import { PlanBadge } from '../components/SubscriptionBadges';
import {
  AlertCircle, ArrowRight, CheckCircle2, Crown, Eye, EyeOff, LayoutDashboard, Lock,
  LogOut, Mail, Settings as SettingsIcon, ShieldCheck, Trash, User, X,
} from '../components/icons';

export default function Account() {
  const { user, loading: authLoading, isAuthenticated, updateProfile, resendVerification, deleteAccount, logout } = useAuth();
  const { subscription, isPro, isAdmin } = useSubscription();
  const { success, error, confirm } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [saved, setSaved] = useState(false);

  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePw, setShowDeletePw] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    document.title = 'Account — NorthStar';
  }, []);

  useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) navigate('/signin', { replace: true, state: { from: '/account' } });
  }, [authLoading, isAuthenticated, navigate]);

  const loadSessions = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingSessions(true);
    try {
      const data = await authApi.sessions();
      setSessions(data?.sessions || []);
    } catch {
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) loadSessions();
  }, [isAuthenticated, loadSessions]);

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;

    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setNameError('Full name must be at least 2 characters.');
      return;
    }
    if (trimmed.length > 80) {
      setNameError('Full name must be 80 characters or fewer.');
      return;
    }
    if (trimmed === user.name) {
      setSaved(true);
      return;
    }

    setSaving(true);
    setNameError('');
    setSaved(false);
    try {
      const data = await updateProfile({ name: trimmed });
      success(data?.message || 'Profile updated.');
      setSaved(true);
    } catch (err) {
      const message = err?.details?.name || err?.message || 'Could not update your profile.';
      setNameError(message);
      error(message);
    } finally {
      setSaving(false);
    }
  };

  const handleResendVerification = async () => {
    if (busyAction) return;
    setBusyAction('verify');
    try {
      const data = await resendVerification({ email: user.email });
      success(data?.message || 'Verification link sent to your email.');
    } catch (err) {
      error(err?.message || 'Could not send verification email.');
    } finally {
      setBusyAction('');
    }
  };

  const handleRevokeSession = async (sessionId) => {
    if (busyAction) return;
    setBusyAction(`rev-${sessionId}`);
    try {
      const data = await authApi.revokeSession(sessionId);
      success('Session revoked.');
      if (data?.revokedCurrent) {
        await logout().catch(() => {});
        navigate('/signin');
        return;
      }
      await loadSessions();
    } catch (err) {
      error(err?.message || 'Could not revoke session.');
    } finally {
      setBusyAction('');
    }
  };

  const handleLogout = async () => {
    if (busyAction) return;
    setBusyAction('logout');
    try {
      await logout();
      success('You have been signed out.');
      navigate('/');
    } catch {
      error('Could not sign out. Please try again.');
    } finally {
      setBusyAction('');
    }
  };

  const handleLogoutAll = async () => {
    if (busyAction) return;
    const ok = await confirm({
      title: 'Sign out everywhere?',
      text: 'This ends your session on every device, including this one. You will need to sign in again.',
      confirmLabel: 'Sign out everywhere',
      tone: 'danger',
    });
    if (!ok) return;

    setBusyAction('all');
    try {
      await authApi.logoutAll();
      success('Signed out of all devices.');
      await logout().catch(() => {});
      navigate('/signin');
    } catch (err) {
      error(err?.message || 'Could not sign out everywhere.');
    } finally {
      setBusyAction('');
    }
  };

  const handleDeleteAccount = async (event) => {
    event.preventDefault();
    if (deleting) return;
    if (!deletePassword) {
      setDeleteError('Enter your current password to confirm account deletion.');
      return;
    }

    setDeleting(true);
    setDeleteError('');
    try {
      await deleteAccount({ currentPassword: deletePassword });
      setDeleteOpen(false);
      success('Your account has been permanently deleted.');
      navigate('/');
    } catch (err) {
      setDeleteError(err?.message || 'Could not delete your account.');
    } finally {
      setDeleting(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div data-surface="silver" className="account-workspace page page--top center" style={{ paddingTop: '22vh' }}>
        <Loader text="Loading your account…" size="lg" />
      </div>
    );
  }

  return (
    <div data-surface="silver" className="account-workspace page page--top page--narrow">
      <Reveal className="page-head">
        <p className="eyebrow">Account</p>
        <h1 className="page-title">Your profile &amp; sessions</h1>
        <p className="page-sub">Manage verification, active sessions, display name, or delete your account.</p>
      </Reveal>

      {/* ---------------- Identity card ---------------- */}
      <Reveal className="glass-panel mb-14" delay={40}>
        <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
          <span className="avatar avatar--lg" aria-hidden="true">
            {initials(user.name)}
          </span>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '1.25rem', marginBottom: 3 }}>{user.name}</h2>
            <p className="row text-soft text-sm" style={{ gap: 6 }}>
              <Mail style={{ width: 14, height: 14 }} />
              {user.email}
            </p>
          </div>
          <Link className="glass-button glass-button--ghost glass-button--sm" to="/dashboard" style={{ marginLeft: 'auto' }}>
            <LayoutDashboard style={{ width: 15, height: 15 }} />
            Dashboard
          </Link>
        </div>

        <hr className="divider" />

        <dl className="meta-list">
          <div className="meta-row">
            <dt>Member since</dt>
            <dd>{formatDate(user.createdAt)}</dd>
          </div>
          <div className="meta-row">
            <dt>Last sign in</dt>
            <dd>{user.lastLoginAt ? relativeTime(user.lastLoginAt) : 'This session'}</dd>
          </div>
          <div className="meta-row">
            <dt>Email verification</dt>
            <dd className="row" style={{ gap: 10 }}>
              {user.emailVerified ? (
                <span style={{ color: '#13754A', fontWeight: 600 }}>Verified</span>
              ) : (
                <>
                  <span style={{ color: '#B42318', fontWeight: 600 }}>Unverified</span>
                  <button
                    type="button"
                    className="glass-button glass-button--ghost glass-button--sm"
                    onClick={handleResendVerification}
                    disabled={Boolean(busyAction)}
                  >
                    {busyAction === 'verify' ? 'Sending…' : 'Send verification email'}
                  </button>
                </>
              )}
            </dd>
          </div>
          <div className="meta-row">
            <dt>File storage</dt>
            <dd>None (temporary processing only)</dd>
          </div>
        </dl>
      </Reveal>

      {/* ---------------- Subscription & Plan ---------------- */}
      <Reveal className="glass-panel mb-14" delay={60}>
        <div className="row-between" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h2 className="row" style={{ fontSize: '1.1rem', gap: 8, margin: 0 }}>
            <Crown style={{ width: 17, height: 17, color: '#1d4ed8' }} />
            Subscription &amp; Plan
          </h2>
          <PlanBadge subscription={subscription} />
        </div>
        <dl className="meta-list" style={{ marginBottom: 14 }}>
          <div className="meta-row">
            <dt>Current status</dt>
            <dd>{subscription?.status || 'FREE'}</dd>
          </div>
          <div className="meta-row">
            <dt>Entitlement source</dt>
            <dd>
              {subscription?.isBetaGrant
                ? 'Administrator-granted Beta Pro'
                : subscription?.isPaid
                  ? 'Paid Subscription (Razorpay)'
                  : 'Standard Free Plan'}
            </dd>
          </div>
          {subscription?.expiresAt && (
            <div className="meta-row">
              <dt>Expires on</dt>
              <dd>{formatDate(subscription.expiresAt)}</dd>
            </div>
          )}
          <div className="meta-row">
            <dt>Image batch limit</dt>
            <dd>{subscription?.limits?.imageMaxFiles || 5} images per batch</dd>
          </div>
        </dl>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <Link to="/pricing" className="ns-btn-pro ns-btn-pro--sm">
            <Crown size={13} /> {isPro ? 'View Pro Plan' : 'Upgrade to Pro'}
          </Link>
          {isAdmin && (
            <Link to="/admin/subscriptions" className="ns-btn-pro ns-btn-pro--outline ns-btn-pro--sm">
              <ShieldCheck size={13} /> Manage Subscriptions (Admin)
            </Link>
          )}
        </div>
      </Reveal>

      {/* ---------------- Profile form ---------------- */}
      <Reveal className="glass-panel mb-14" delay={80}>
        <h2 className="row mb-20" style={{ fontSize: '1.1rem', gap: 8 }}>
          <SettingsIcon style={{ width: 17, height: 17, color: 'var(--blue)' }} />
          Display name
        </h2>

        {nameError && (
          <div className="form-alert mb-20" role="alert">
            <AlertCircle />
            <span>{nameError}</span>
          </div>
        )}
        {saved && !nameError && (
          <div className="form-alert form-alert--success mb-20" role="status">
            <CheckCircle2 />
            <span>Your profile is up to date.</span>
          </div>
        )}

        <form className="form" onSubmit={handleSave} noValidate>
          <div className="field">
            <label className="label" htmlFor="acct-name">
              Full Name<span className="req" aria-hidden="true">*</span>
            </label>
            <div className="input-wrap">
              <span className="input-icon" aria-hidden="true">
                <User />
              </span>
              <input
                id="acct-name"
                name="name"
                type="text"
                className="glass-input"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError('');
                  if (saved) setSaved(false);
                }}
                disabled={saving}
                maxLength={80}
                autoComplete="name"
                aria-invalid={Boolean(nameError)}
                aria-describedby={nameError ? 'acct-name-err' : 'acct-name-hint'}
                required
              />
            </div>
            {nameError ? (
              <p className="field-error" id="acct-name-err">
                <AlertCircle /> {nameError}
              </p>
            ) : (
              <p className="text-dim text-sm" id="acct-name-hint" style={{ marginTop: 6 }}>
                Shown on your dashboard and in recent activity.
              </p>
            )}
          </div>

          <div className="field">
            <label className="label" htmlFor="acct-email">
              Email
            </label>
            <div className="input-wrap">
              <span className="input-icon" aria-hidden="true">
                <Mail />
              </span>
              <input
                id="acct-email"
                type="email"
                className="glass-input"
                value={user.email}
                disabled
                aria-describedby="acct-email-hint"
              />
            </div>
            <p className="text-dim text-sm" id="acct-email-hint" style={{ marginTop: 6 }}>
              Your email identifies the account and cannot be changed here.
            </p>
          </div>

          <button type="submit" className="glass-button glass-button--block" disabled={saving}>
            {saving ? <Loader text="Saving…" /> : 'Save Changes'}
          </button>
        </form>
      </Reveal>

      {/* ---------------- Sessions ---------------- */}
      <Reveal className="glass-panel mb-14" delay={120}>
        <h2 className="row mb-20" style={{ fontSize: '1.1rem', gap: 8 }}>
          <Lock style={{ width: 17, height: 17, color: 'var(--purple)' }} />
          Active sessions
        </h2>

        <div className="note mb-20">
          <ShieldCheck style={{ width: 16, height: 16, color: 'var(--cyan)', flexShrink: 0 }} />
          <span>
            Sessions use HttpOnly, SameSite cookies and rotate on sign-in. Revoking a session signs that device out immediately.
          </span>
        </div>

        {loadingSessions ? (
          <div className="center" style={{ padding: '12px 0 18px' }}>
            <Loader text="Loading sessions…" />
          </div>
        ) : sessions.length > 0 && (
          <ul className="file-list mb-20" aria-label="Active sessions">
            {sessions.map((s) => (
              <li key={s.id} className="file-row">
                <span className="file-meta">
                  <span className="file-name" style={{ fontSize: '0.88rem' }}>
                    {s.current ? 'Current session' : 'Signed-in session'}
                    {s.rememberMe ? ' (Persistent)' : ''}
                  </span>
                  <span className="file-sub">
                    <span>Active {relativeTime(s.lastUsedAt || s.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {s.userAgent}
                    </span>
                  </span>
                </span>
                <span className="file-actions">
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    onClick={() => handleRevokeSession(s.id)}
                    disabled={Boolean(busyAction)}
                    aria-label="Revoke session"
                    title="Revoke session"
                  >
                    <X />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="action-row" style={{ justifyContent: 'flex-start' }}>
          <button type="button" className="glass-button glass-button--ghost" onClick={handleLogout} disabled={Boolean(busyAction)}>
            <LogOut style={{ width: 16, height: 16 }} />
            {busyAction === 'logout' ? 'Signing out…' : 'Sign out'}
          </button>
          <button type="button" className="glass-button glass-button--ghost" onClick={handleLogoutAll} disabled={Boolean(busyAction)}>
            <LogOut style={{ width: 16, height: 16 }} />
            {busyAction === 'all' ? 'Working…' : 'Sign out everywhere'}
          </button>
        </div>
      </Reveal>

      {/* ---------------- Delete account ---------------- */}
      <Reveal className="glass-panel mb-14" delay={140}>
        <h2 className="row mb-12" style={{ fontSize: '1.1rem', gap: 8, color: '#B42318' }}>
          <Trash style={{ width: 17, height: 17 }} />
          Delete account
        </h2>
        <p className="text-soft text-sm mb-20">
          Permanently remove your account, active sessions, and activity metadata. You will need to enter your current password.
        </p>
        <button
          type="button"
          className="glass-button glass-button--danger"
          onClick={() => {
            setDeletePassword('');
            setDeleteError('');
            setDeleteOpen(true);
          }}
        >
          <Trash style={{ width: 16, height: 16 }} />
          Delete my account
        </button>
      </Reveal>

      <GlassModal
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        labelledBy="delete-acct-title"
      >
        <h2 id="delete-acct-title" style={{ fontSize: '1.25rem', marginBottom: 8 }}>Confirm account deletion</h2>
        <p className="text-soft text-sm mb-20">
          This action permanently deletes <strong>{user.email}</strong> and its activity history. Enter your current password to continue.
        </p>
        {deleteError && (
          <div className="form-alert form-alert--error mb-14" role="alert">
            <AlertCircle />
            <span>{deleteError}</span>
          </div>
        )}
        <form className="form" onSubmit={handleDeleteAccount} noValidate>
          <div className="field">
            <label className="label" htmlFor="delete-acct-pw">Current password</label>
            <div className="input-wrap">
              <span className="input-icon" aria-hidden="true"><Lock /></span>
              <input
                id="delete-acct-pw"
                type={showDeletePw ? 'text' : 'password'}
                className="glass-input"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={deletePassword}
                onChange={(e) => { setDeletePassword(e.target.value); setDeleteError(''); }}
                disabled={deleting}
                required
              />
              <button
                type="button"
                className="reveal-btn"
                onClick={() => setShowDeletePw((v) => !v)}
                aria-label={showDeletePw ? 'Hide password' : 'Show password'}
              >
                {showDeletePw ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </div>
          <div className="action-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="glass-button glass-button--ghost" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Cancel
            </button>
            <button type="submit" className="glass-button glass-button--danger" disabled={deleting}>
              {deleting ? <Loader text="Deleting…" /> : 'Permanently Delete'}
            </button>
          </div>
        </form>
      </GlassModal>

      <Reveal className="center" delay={160}>
        <Link className="link row" to="/dashboard" style={{ gap: 6, justifyContent: 'center' }}>
          Back to dashboard <ArrowRight style={{ width: 14, height: 14 }} />
        </Link>
      </Reveal>
    </div>
  );
}
