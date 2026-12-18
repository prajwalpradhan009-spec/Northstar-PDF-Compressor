import { Link } from 'react-router-dom';
import { useSubscription } from '../context/SubscriptionContext';
import { useCardPointerFx } from '../lib/proMotion';
import { formatDate } from '../lib/format';
import { ArrowRight, Crown, Lock } from './icons';
import { getProFeatureIcon } from './ProStudioIcons';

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
        <span style={{ fontSize: '0.88rem', color: 'var(--saas-body)' }}>
          {isPro ? (
            <>
              Active Pro entitlement
              {subscription?.isBetaGrant ? ' (Admin-granted Beta)' : subscription?.isPaid ? ' (Paid)' : ''}
              {' · '}
              <strong style={{ color: 'var(--saas-heading)' }}>Expires:</strong> {expiryText}
            </>
          ) : (
            <>
              Free Plan ({subscription?.limits?.imageMaxFiles || 5} images/batch, {subscription?.limits?.pdfMaxFiles || 10} PDFs/merge)
            </>
          )}
        </span>
      </div>
      {!isPro && (
        <Link to="/pricing" className="ns-btn-pro ns-btn-pro--sm" data-magnetic="">
          <Crown size={13} /> Upgrade to Pro
        </Link>
      )}
    </div>
  );
}
export function ProToolCard({ feature }) {
  const { isPro, openUpgradeModal } = useSubscription();
  const pointerFx = useCardPointerFx();
  const Icon = getProFeatureIcon(feature.key);
  const isDisabledByAdmin = feature.implemented && !feature.enabled;
  const unlocked = isPro && !isDisabledByAdmin;

  return (
    <article
      className="ns-pro-card"
      data-pro-card=""
      data-category={feature.category || 'pdf'}
      {...pointerFx}
    >
      <div className="ns-pro-card__body">
        <div className="ns-pro-card__head">
          <span className="ns-pro-card__icon" aria-hidden="true">
            <Icon size={24} />
          </span>
          <div className="ns-pro-card__badges">
            {unlocked ? (
              <span className="ns-plan-badge ns-plan-badge--pro">
                <Crown size={11} /> Unlocked
              </span>
            ) : (
              <>
                <span className="ns-premium-pill">
                  <Crown size={11} /> Pro
                </span>
                <span className="ns-lock-chip">
                  <Lock size={11} /> Locked
                </span>
              </>
            )}
          </div>
        </div>
        <h3 className="ns-pro-card__title">{feature.name}</h3>
        <p className="ns-pro-card__desc">{feature.description}</p>
      </div>

      <div className="ns-pro-card__foot">
        {unlocked ? (
          <Link
            to={feature.route || '/pro-tools'}
            className="ns-btn-pro ns-btn-pro--sm"
            style={{ width: '100%' }}
            data-magnetic=""
          >
            Open Tool <ArrowRight size={14} />
          </Link>
        ) : (
          <>
            <button
              type="button"
              className="ns-btn-pro ns-btn-pro--sm"
              style={{ flex: 1 }}
              data-magnetic=""
              onClick={() => openUpgradeModal(feature)}
            >
              <Lock size={12} /> Upgrade to Pro
            </button>
            <button
              type="button"
              className="ns-btn-pro ns-btn-pro--outline ns-btn-pro--sm"
              onClick={() => openUpgradeModal(feature)}
            >
              Benefits
            </button>
          </>
        )}
      </div>
    </article>
  );
}
