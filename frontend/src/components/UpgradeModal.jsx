import { Link } from 'react-router-dom';
import GlassModal from './GlassModal';
import { ArrowRight, CheckCircle2, Crown, Lock } from './icons';

export default function UpgradeModal({ open, feature, subscription, onClose }) {
  if (!open) return null;

  const featureName = feature?.name || 'NorthStar Pro Feature';
  const description =
    feature?.description
    || 'Unlock advanced PDF workflows, bulk image compression, and priority processing limits.';
  const benefits = Array.isArray(feature?.benefits) && feature.benefits.length > 0
    ? feature.benefits
    : [
      'Access all active Pro PDF & Image tools',
      'Higher file count, page, and megabyte limits',
      'Priority queue admission for faster processing',
    ];

  const status = subscription?.status || 'FREE';
  const statusHint =
    status === 'PRO_EXPIRED'
      ? 'Your previous Pro subscription has expired. Renew to restore access.'
      : status === 'PRO_PENDING'
        ? 'Your Pro payment is awaiting verification. Access unlocks once confirmed.'
        : status === 'PRO_CANCELLED'
          ? 'Your Pro subscription was cancelled. Reactivate anytime.'
          : 'You are currently on the Free plan.';

  return (
    <GlassModal open={open} onClose={onClose} labelledBy="upgrade-modal-title">
      <div className="ns-upgrade-modal">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="ns-premium-pill">
            <Crown size={12} /> Premium Feature
          </span>
          <span className="ns-lock-chip">
            <Lock size={11} /> Pro Required
          </span>
        </div>

        <div className="ns-upgrade-hero">
          <span className="ns-upgrade-hero__icon" aria-hidden="true">
            <Lock size={20} />
          </span>
          <div>
            <h2 id="upgrade-modal-title" style={{ margin: '0 0 4px', fontSize: '1.25rem', color: '#0f172a' }}>
              {featureName}
            </h2>
            <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155', lineHeight: 1.5 }}>
              {description}
            </p>
          </div>
        </div>

        <div>
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#475569' }}>
            What you unlock with Pro
          </p>
          <ul className="ns-upgrade-benefits">
            {benefits.map((item) => (
              <li key={item}>
                <CheckCircle2 size={16} style={{ color: '#1d4ed8', flexShrink: 0 }} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
          {statusHint}
        </p>

        <div className="row" style={{ gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 4 }}>
          <button
            type="button"
            className="glass-button glass-button--ghost glass-button--sm"
            onClick={onClose}
          >
            Maybe later
          </button>
          <Link
            to="/pricing"
            className="ns-btn-pro"
            onClick={onClose}
          >
            <Crown size={15} />
            Upgrade to Pro
            <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </GlassModal>
  );
}
