import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Reveal from '../components/Reveal';
import GlassModal from '../components/GlassModal';
import { Loader } from '../components/Loader';
import { PlanBadge } from '../components/SubscriptionBadges';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useToast } from '../context/ToastContext';
import { admin as adminApi } from '../lib/api';
import { formatDate, relativeTime } from '../lib/format';
import { Clock, Crown, ShieldCheck, Sliders } from '../components/icons';

export default function AdminSubscriptions() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { isAdmin, refreshSubscription, refreshCatalog } = useSubscription();
  const { success, error } = useToast();

  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  const [config, setConfig] = useState(null);
  const [savingConfig, setSavingConfig] = useState(false);

  const [historyModal, setHistoryModal] = useState(null);
  const [grantModal, setGrantModal] = useState(null);
  const [grantDays, setGrantDays] = useState('30');
  const [grantExpiry, setGrantExpiry] = useState('');
  const [grantReason, setGrantReason] = useState('Beta tester Pro access');

  useEffect(() => {
    document.title = 'Admin Subscriptions — NorthStar';
  }, []);

  const loadAll = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const [uData, cData] = await Promise.all([
        adminApi.users(q),
        adminApi.getConfig(),
      ]);
      setUsers(uData?.users || []);
      setConfig(cData || null);
    } catch (err) {
      error(err?.message || 'Failed to load admin subscription data.');
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => {
    if (isAuthenticated && isAdmin) {
      loadAll('');
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, isAuthenticated, isAdmin, loadAll]);

  const handleSearch = (e) => {
    e.preventDefault();
    loadAll(search);
  };

  const handleGrantSubmit = async (e) => {
    e.preventDefault();
    if (!grantModal) return;
    setBusyId(grantModal.id);
    try {
      await adminApi.grantPro(grantModal.id, {
        durationDays: Number(grantDays) || 30,
        expiresAt: grantExpiry ? new Date(grantExpiry).toISOString() : null,
        reason: grantReason,
      });
      success(`Granted beta Pro access to ${grantModal.email}.`);
      setGrantModal(null);
      await loadAll(search);
      await refreshSubscription();
    } catch (err) {
      error(err?.message || 'Could not grant Pro access.');
    } finally {
      setBusyId('');
    }
  };

  const handleExtend = async (user) => {
    setBusyId(user.id);
    try {
      await adminApi.extendPro(user.id, { additionalDays: 30, reason: 'Admin +30d extension' });
      success(`Extended ${user.email} by 30 days.`);
      await loadAll(search);
      await refreshSubscription();
    } catch (err) {
      error(err?.message || 'Could not extend subscription.');
    } finally {
      setBusyId('');
    }
  };

  const handleRevoke = async (user) => {
    setBusyId(user.id);
    try {
      await adminApi.revokePro(user.id, { reason: 'Revoked via admin console' });
      success(`Revoked Pro access for ${user.email}.`);
      await loadAll(search);
      await refreshSubscription();
    } catch (err) {
      error(err?.message || 'Could not revoke Pro access.');
    } finally {
      setBusyId('');
    }
  };

  const openHistory = async (user) => {
    setBusyId(user.id);
    try {
      const data = await adminApi.history(user.id);
      setHistoryModal(data);
    } catch (err) {
      error(err?.message || 'Could not load subscription history.');
    } finally {
      setBusyId('');
    }
  };

  const handleToggleFeature = async (feat) => {
    if (!feat.implemented) return;
    setSavingConfig(true);
    try {
      const updated = await adminApi.updateConfig({
        featureOverrides: {
          [feat.key]: { enabled: !feat.enabled },
        },
      });
      setConfig((prev) => (prev ? { ...prev, proFeatures: updated.proFeatures } : prev));
      await refreshCatalog();
      success(`${feat.name} ${!feat.enabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      error(err?.message || 'Could not update feature flag.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleLimitChange = (tier, field, value) => {
    setConfig((prev) => ({
      ...prev,
      limits: {
        ...prev.limits,
        [tier]: {
          ...prev.limits[tier],
          [field]: Number(value) || 0,
        },
      },
    }));
  };

  const handleSaveLimits = async () => {
    if (!config?.limits) return;
    setSavingConfig(true);
    try {
      const updated = await adminApi.updateConfig({ limits: config.limits });
      setConfig((prev) => (prev ? { ...prev, limits: updated.limits } : prev));
      await refreshCatalog();
      await refreshSubscription();
      success('Plan limits saved.');
    } catch (err) {
      error(err?.message || 'Could not save plan limits.');
    } finally {
      setSavingConfig(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div data-surface="silver" className="account-workspace page page--top center" style={{ paddingTop: '22vh' }}>
        <Loader text="Loading Admin Console…" size="lg" />
      </div>
    );
  }

  if (!isAuthenticated || !isAdmin) {
    return (
      <div data-surface="silver" className="account-workspace page page--top page--narrow">
        <Reveal className="glass-panel">
          <h1 className="page-title" style={{ fontSize: '1.6rem' }}>Administrator Access Required</h1>
          <p className="text-soft" style={{ marginTop: 8 }}>
            This console is restricted to NorthStar administrators (`role: admin` or `ADMIN_EMAILS`).
          </p>
          <Link to="/dashboard" className="glass-button glass-button--sm" style={{ marginTop: 14 }}>
            Return to Dashboard
          </Link>
        </Reveal>
      </div>
    );
  }

  return (
    <div data-surface="silver" className="account-workspace page page--top">
      <Reveal className="page-head">
        <div className="row" style={{ gap: 8 }}>
          <span className="ns-premium-pill"><ShieldCheck size={12} /> Admin Console</span>
        </div>
        <h1 className="page-title" style={{ marginTop: 10 }}>Subscription &amp; Feature Controls</h1>
        <p className="page-sub">
          Grant beta Pro access, manage expiry dates, inspect subscription history, and configure plan limits.
        </p>
      </Reveal>

      {/* Users & Subscriptions */}
      <Reveal className="glass-panel" style={{ marginBottom: 24 }}>
        <div className="row-between" style={{ marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Accounts &amp; Entitlements</h2>
          <form onSubmit={handleSearch} className="row" style={{ gap: 8 }}>
            <input
              className="glass-input"
              placeholder="Search name or email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ minWidth: 220 }}
            />
            <button type="submit" className="ns-btn-pro ns-btn-pro--sm">Search</button>
          </form>
        </div>

        <div className="ns-admin-table-wrap">
          <table className="ns-admin-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Status</th>
                <th>Source</th>
                <th>Expiry</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const sub = u.subscription;
                const busy = busyId === u.id;
                return (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.name}</strong>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{u.email}</div>
                    </td>
                    <td><PlanBadge subscription={sub} /></td>
                    <td>
                      <span style={{ fontSize: '0.8rem', color: '#334155' }}>
                        {sub?.isBetaGrant ? 'Admin Beta' : sub?.isPaid ? 'Razorpay Paid' : sub?.source || 'NONE'}
                      </span>
                    </td>
                    <td>
                      {sub?.expiresAt ? formatDate(sub.expiresAt) : '—'}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="ns-btn-pro ns-btn-pro--sm"
                          disabled={busy}
                          onClick={() => {
                            setGrantModal(u);
                            setGrantDays('30');
                            setGrantExpiry('');
                            setGrantReason('Beta tester Pro access');
                          }}
                        >
                          <Crown size={12} /> Grant Pro
                        </button>
                        <button
                          type="button"
                          className="ns-btn-pro ns-btn-pro--outline ns-btn-pro--sm"
                          disabled={busy}
                          onClick={() => handleExtend(u)}
                        >
                          +30d
                        </button>
                        {sub?.isPro && (
                          <button
                            type="button"
                            className="glass-button glass-button--ghost glass-button--sm"
                            disabled={busy}
                            onClick={() => handleRevoke(u)}
                          >
                            Revoke
                          </button>
                        )}
                        <button
                          type="button"
                          className="glass-button glass-button--ghost glass-button--sm"
                          disabled={busy}
                          onClick={() => openHistory(u)}
                        >
                          <Clock size={12} /> History
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: 24 }}>
                    No matching users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Reveal>

      {/* Plan Limits & Feature Toggles */}
      {config && (
        <div className="grid grid-2" style={{ gap: 20 }}>
          <Reveal className="glass-panel">
            <h2 className="row" style={{ margin: '0 0 14px', fontSize: '1.1rem', gap: 8 }}>
              <Sliders size={17} style={{ color: '#1d4ed8' }} /> Plan Limits
            </h2>
            {['FREE', 'PRO'].map((tier) => (
              <div key={tier} style={{ marginBottom: 16 }}>
                <p style={{ fontWeight: 700, fontSize: '0.85rem', marginBottom: 8 }}>{tier} Tier</p>
                <div className="grid grid-2" style={{ gap: 10 }}>
                  {[
                    ['pdfMaxFiles', 'Max PDFs'],
                    ['pdfMaxUploadMb', 'Max PDF MB'],
                    ['imageMaxFiles', 'Max Images'],
                    ['dailyProOps', 'Daily Pro Ops'],
                  ].map(([field, label]) => (
                    <label key={field} style={{ fontSize: '0.78rem', color: '#475569' }}>
                      {label}
                      <input
                        type="number"
                        className="glass-input"
                        value={config.limits?.[tier]?.[field] ?? 0}
                        onChange={(e) => handleLimitChange(tier, field, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <button type="button" className="ns-btn-pro ns-btn-pro--sm" onClick={handleSaveLimits} disabled={savingConfig}>
              {savingConfig ? 'Saving…' : 'Save Plan Limits'}
            </button>
          </Reveal>

          <Reveal className="glass-panel">
            <h2 className="row" style={{ margin: '0 0 14px', fontSize: '1.1rem', gap: 8 }}>
              <Crown size={17} style={{ color: '#1d4ed8' }} /> Premium Feature Flags
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto' }}>
              {(config.proFeatures || []).map((feat) => (
                <div
                  key={feat.key}
                  className="row-between"
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: '#f8fafc',
                    border: '1px solid rgba(15,23,42,0.08)',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '0.86rem' }}>{feat.name}</strong>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      {feat.implemented ? (feat.enabled ? 'Active' : 'Disabled') : 'In Development (locked)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={feat.enabled ? 'ns-btn-pro ns-btn-pro--sm' : 'glass-button glass-button--ghost glass-button--sm'}
                    disabled={!feat.implemented || savingConfig}
                    onClick={() => handleToggleFeature(feat)}
                  >
                    {!feat.implemented ? 'Coming Soon' : feat.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      )}

      {/* Grant Pro Modal */}
      <GlassModal open={Boolean(grantModal)} onClose={() => setGrantModal(null)} labelledBy="grant-modal-title">
        {grantModal && (
          <form onSubmit={handleGrantSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 id="grant-modal-title" style={{ margin: 0, fontSize: '1.2rem' }}>
              Grant Beta Pro Access
            </h2>
            <p style={{ margin: 0, fontSize: '0.86rem', color: '#475569' }}>
              Target account: <strong>{grantModal.email}</strong>
            </p>
            <label style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              Duration (days)
              <input
                type="number"
                min="1"
                max="3650"
                className="glass-input"
                value={grantDays}
                onChange={(e) => setGrantDays(e.target.value)}
              />
            </label>
            <label style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              Or explicit expiry date (optional)
              <input
                type="date"
                className="glass-input"
                value={grantExpiry}
                onChange={(e) => setGrantExpiry(e.target.value)}
              />
            </label>
            <label style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              Note / Reason
              <input
                className="glass-input"
                value={grantReason}
                onChange={(e) => setGrantReason(e.target.value)}
              />
            </label>
            <div className="row" style={{ gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="glass-button glass-button--ghost glass-button--sm" onClick={() => setGrantModal(null)}>
                Cancel
              </button>
              <button type="submit" className="ns-btn-pro ns-btn-pro--sm" disabled={busyId === grantModal.id}>
                Activate Beta Pro
              </button>
            </div>
          </form>
        )}
      </GlassModal>

      {/* History Modal */}
      <GlassModal open={Boolean(historyModal)} onClose={() => setHistoryModal(null)} labelledBy="history-modal-title">
        {historyModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 id="history-modal-title" style={{ margin: 0, fontSize: '1.15rem' }}>
              Subscription History — {historyModal.user?.email}
            </h2>
            <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(historyModal.history || []).map((entry, idx) => (
                <div key={entry._id || idx} style={{ padding: '10px 12px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div className="row-between">
                    <strong style={{ fontSize: '0.84rem' }}>{entry.action}</strong>
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{relativeTime(entry.createdAt)}</span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#334155', marginTop: 4 }}>
                    {entry.fromStatus || 'NONE'} → <strong>{entry.toStatus}</strong> ({entry.source})
                  </div>
                  {entry.note && <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 2 }}>{entry.note}</div>}
                </div>
              ))}
              {(!historyModal.history || historyModal.history.length === 0) && (
                <p style={{ color: '#64748b', fontSize: '0.86rem' }}>No history entries yet.</p>
              )}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="glass-button glass-button--ghost glass-button--sm" onClick={() => setHistoryModal(null)}>
                Close
              </button>
            </div>
          </div>
        )}
      </GlassModal>
    </div>
  );
}
