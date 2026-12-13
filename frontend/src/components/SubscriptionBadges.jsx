import { Link } from 'react-router-dom';
import { useSubscription } from '../context/SubscriptionContext';
import { formatDate } from '../lib/format';
import { ArrowRight, Crown, Lock, Sparkle, Zap } from './icons';

export function PlanBadge({ subscription }) {
  const status = subscription?.status || 'FREE';
  const isPro = Boolean(subscription?.isPro && status === 'PRO_ACTIVE');

  if (isPro) {
    return (
      <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className="ns-plan-badge ns-plan-badge--pro">
          <Crown size={12} /> Pro Member
        </span>
        {subscription?.isBetaGrant && (
          <span className="ns-plan-badge ns-plan-badge--beta">Beta Access</span>
        )}
      </span>
    );
  }

  if (status === 'PRO_EXPIRED') {
    return <span className="ns-plan-badge ns-plan-badge--warn">Pro Expired</span>;
  }
  if (status === 'PRO_PENDING') {
    return <span className="ns-plan-badge ns-plan-badge--warn">Payment Pending</span>;
  }
  if (status === 'PRO_CANCELLED') {
    return <span className="ns-plan-badge ns-plan-badge--free">Pro Cancelled</span>;
  }

  return <span className="ns-plan-badge ns-plan-badge--free">Free Plan</span>;
}

export function SubscriptionStatusBanner() {
  const { subscription, isPro } = useSubscription();
  const expiryText = subscription?.expiresAt ? formatDate(subscription.expiresAt) : 'No expiry';

  return (
    <div className="ns-status-banner">
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <PlanBadge subscription={subscription} />
        <span style={{ fontSize: '0.86rem', color: '#334155' }}>
          {isPro ? (
            <>
              Active Pro entitlement
              {subscription?.isBetaGrant ? ' (Admin-granted Beta)' : subscription?.isPaid ? ' (Paid)' : ''}
              {' · '}
              <strong>Expires:</strong> {expiryText}
            </>
          ) : (
            <>
              Using Free Plan ({subscription?.limits?.imageMaxFiles || 5} images/batch, {subscription?.limits?.pdfMaxFiles || 10} PDFs/merge)
            </>
          )}
        </span>
      </div>
      {!isPro && (
        <Link to="/pricing" className="ns-btn-pro ns-btn-pro--sm">
          <Crown size={13} /> Upgrade to Pro
        </Link>
      )}
    </div>
  );
}

export function ProToolCard({ feature, icon: Icon = Zap }) {
  const { isPro, openUpgradeModal } = useSubscription();
  const isComingSoon = !feature.implemented || feature.status === 'coming_soon';
  const isDisabledByAdmin = feature.implemented && !feature.enabled;
  const unlocked = isPro && !isComingSoon && !isDisabledByAdmin;

  if (isComingSoon) {
    return (
      <article className="ns-pro-card ns-pro-card--soon" aria-disabled="true">
        <div>
          <div className="ns-pro-card__head">
            <span className="ns-pro-card__icon" aria-hidden="true"><Icon size={18} /></span>
            <div className="ns-pro-card__badges">
              <span className="ns-plan-badge ns-plan-badge--soon">In Development</span>
              <span className="ns-premium-pill"><Crown size={11} /> Pro</span>
            </div>
          </div>
          <h3 className="ns-pro-card__title" style={{ marginTop: 12 }}>{feature.name}</h3>
          <p className="ns-pro-card__desc">{feature.description}</p>
        </div>
        <div className="ns-pro-card__foot">
          <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Not yet released</span>
          <span className="ns-lock-chip" style={{ background: '#64748b' }}>
            <Sparkle size={11} /> Roadmap
          </span>
        </div>
      </article>
    );
  }

  if (!unlocked) {
    return (
      <article className="ns-pro-card ns-pro-card--locked">
        <div>
          <div className="ns-pro-card__head">
            <span className="ns-pro-card__icon" aria-hidden="true"><Icon size={18} /></span>
            <div className="ns-pro-card__badges">
              <span className="ns-premium-pill"><Crown size={11} /> Premium</span>
              <span className="ns-lock-chip"><Lock size={11} /> Locked</span>
            </div>
          </div>
          <h3 className="ns-pro-card__title" style={{ marginTop: 12 }}>{feature.name}</h3>
          <p className="ns-pro-card__desc">{feature.description}</p>
        </div>
        <div className="ns-pro-card__foot">
          <button
            type="button"
            className="ns-btn-pro ns-btn-pro--sm"
            onClick={() => openUpgradeModal(feature)}
          >
            <Lock size={12} /> Upgrade to Pro
          </button>
          <button
            type="button"
            className="ns-btn-pro ns-btn-pro--outline ns-btn-pro--sm"
            onClick={() => openUpgradeModal(feature)}
          >
            Details
          </button>
        </div>
      </article>
    );
  }

  return (
    <Link to={feature.route || '/pro-tools'} className="ns-pro-card" style={{ textDecoration: 'none' }}>
      <div>
        <div className="ns-pro-card__head">
          <span className="ns-pro-card__icon" aria-hidden="true"><Icon size={18} /></span>
          <div className="ns-pro-card__badges">
            <span className="ns-plan-badge ns-plan-badge--pro"><Crown size={11} /> Pro Unlocked</span>
          </div>
        </div>
        <h3 className="ns-pro-card__title" style={{ marginTop: 12 }}>{feature.name}</h3>
        <p className="ns-pro-card__desc">{feature.description}</p>
      </div>
      <div className="ns-pro-card__foot">
        <span style={{ fontSize: '0.84rem', fontWeight: 600, color: '#1d4ed8', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          Open tool <ArrowRight size={14} />
        </span>
      </div>
    </Link>
  );
}
