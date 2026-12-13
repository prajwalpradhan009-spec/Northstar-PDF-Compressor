import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useToast } from '../context/ToastContext';
import { subscription as subApi } from '../lib/api';
import { formatDate } from '../lib/format';
import { useProScrollAnimations } from '../lib/proMotion';
import { ArrowRight, CheckCircle2, Crown, Lock, ShieldCheck } from '../components/icons';
import { PlanBadge, UpcomingRoadmapSection } from '../components/SubscriptionBadges';
import { getProFeatureIcon } from '../components/ProStudioIcons';
import '../styles/ai-studio.css';

export default function Pricing() {
  const { isAuthenticated } = useAuth();
  const { catalog, freeFeatures, proFeatures, subscription, isPro } = useSubscription();
  const { info } = useToast();
  const [billing, setBilling] = useState('monthly');
  const [requesting, setRequesting] = useState(false);
  const pageRef = useRef(null);

  useEffect(() => {
    document.title = 'Pricing — NorthStar Free & Pro';
  }, []);

  const proMonthly = catalog?.plans?.PRO?.priceMonthlyInr ?? 99;
  const proAnnual = catalog?.plans?.PRO?.priceAnnualInr ?? 999;
  const gatewayEnabled = Boolean(catalog?.paymentGateway?.enabled);

  const activeProTools = proFeatures.filter((f) => f.implemented && f.enabled);
  const roadmapTools = proFeatures.filter((f) => !f.implemented);

  useProScrollAnimations(pageRef, [activeProTools.length, roadmapTools.length]);

  const handleCheckout = async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      await subApi.checkoutIntent({ billing });
    } catch (err) {
      info(err?.message || 'Online checkout is not enabled yet. Contact an admin for beta Pro access.');
    } finally {
      setRequesting(false);
    }
  };

  return (
    <div ref={pageRef} data-surface="silver" className="ns-saas-page account-workspace page page--top">
      <div className="page-head" data-pro-section="">
        <p className="eyebrow">Plans &amp; Pricing</p>
        <h1 className="page-title" data-pro-reveal="heading">Simple Free &amp; Pro access</h1>
        <p className="page-sub" style={{ color: 'var(--saas-body)' }}>
          Use NorthStar’s core PDF merger and Sharp image tools for free, or unlock advanced PDF workflows,
          bulk image compression, and priority limits with Pro.
        </p>

        <div className="row" style={{ gap: 14, marginTop: 18, flexWrap: 'wrap' }}>
          <div className="ns-billing-toggle" role="group" aria-label="Billing interval">
            <button
              type="button"
              className={billing === 'monthly' ? 'active' : ''}
              onClick={() => setBilling('monthly')}
            >
              Monthly (₹99)
            </button>
            <button
              type="button"
              className={billing === 'annual' ? 'active' : ''}
              onClick={() => setBilling('annual')}
            >
              Annual (₹999 · Save 16%)
            </button>
          </div>
          {isAuthenticated && <PlanBadge subscription={subscription} />}
        </div>
      </div>

      <div className="ns-pricing-grid" data-pro-grid="">
        {/* Free Plan */}
        <div className="ns-price-card" data-pro-card="">
          <div className="row-between">
            <div>
              <span className="ns-plan-badge ns-plan-badge--free">Free Plan</span>
              <h2 style={{ margin: '10px 0 4px', fontSize: '1.45rem' }}>NorthStar Free</h2>
              <p style={{ margin: 0, fontSize: '0.88rem', color: '#475569' }}>
                Everyday PDF merging and image optimization for registered accounts.
              </p>
            </div>
          </div>

          <div>
            <span className="ns-price-amount">₹0</span>{' '}
            <span className="ns-price-period">/ forever</span>
          </div>

          <ul className="ns-upgrade-benefits">
            {(freeFeatures.length ? freeFeatures : [
              { key: 'pdf_merge', name: 'PDF Merger' },
              { key: 'image_compress_basic', name: 'Basic Image Compressor' },
              { key: 'image_resize', name: 'Image Resizer' },
              { key: 'image_convert_basic', name: 'Basic Format Conversion' },
              { key: 'dashboard_basic', name: 'Basic Dashboard & Recent Activity' },
            ]).map((f) => (
              <li key={f.key}>
                <CheckCircle2 size={16} style={{ color: '#4F6631', flexShrink: 0 }} />
                <span>{f.name}</span>
              </li>
            ))}
          </ul>

          <div style={{ marginTop: 'auto', paddingTop: 12 }}>
            {isAuthenticated ? (
              <Link to="/dashboard" className="ns-btn-pro ns-btn-pro--outline" style={{ width: '100%' }}>
                Go to Dashboard <ArrowRight size={15} />
              </Link>
            ) : (
              <Link to="/signup" className="ns-btn-pro ns-btn-pro--outline" style={{ width: '100%' }}>
                Create Free Account <ArrowRight size={15} />
              </Link>
            )}
          </div>
        </div>

        {/* Pro Plan */}
        <div className="ns-price-card ns-price-card--pro" data-pro-card="">
          <div className="row-between">
            <div>
              <span className="ns-plan-badge ns-plan-badge--pro">
                <Crown size={12} /> Pro Plan
              </span>
              <h2 style={{ margin: '10px 0 4px', fontSize: '1.45rem', color: '#0f172a' }}>NorthStar Pro</h2>
              <p style={{ margin: 0, fontSize: '0.88rem', color: '#475569' }}>
                Advanced PDF studio, bulk image pipelines, and expanded workspace limits.
              </p>
            </div>
          </div>

          <div>
            <span className="ns-price-amount">
              ₹{billing === 'monthly' ? proMonthly : proAnnual}
            </span>{' '}
            <span className="ns-price-period">
              / {billing === 'monthly' ? 'month' : 'year'}
            </span>
          </div>

          <ul className="ns-upgrade-benefits">
            {activeProTools.map((f) => {
              const Icon = f.category === 'ai' ? getProFeatureIcon(f.key) : CheckCircle2;
              return (
                <li key={f.key}>
                  <Icon size={16} style={{ color: 'var(--saas-blue)', flexShrink: 0 }} />
                  <span><strong style={{ color: 'var(--saas-heading)' }}>{f.name}</strong></span>
                </li>
              );
            })}
          </ul>

          <div style={{ marginTop: 'auto', paddingTop: 12 }}>
            {isPro ? (
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <Link to="/pro-tools" className="ns-btn-pro" style={{ width: '100%' }} data-magnetic="">
                  <Crown size={15} /> Open Pro Tools
                  <ArrowRight size={15} />
                </Link>
                <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: 'var(--saas-body)' }}>
                  Active until {subscription?.expiresAt ? formatDate(subscription.expiresAt) : 'further notice'}.
                </p>
              </div>
            ) : !isAuthenticated ? (
              <Link to="/signin" state={{ from: '/pricing' }} className="ns-btn-pro" style={{ width: '100%' }} data-magnetic="">
                Sign in to Upgrade <ArrowRight size={15} />
              </Link>
            ) : gatewayEnabled ? (
              <button
                type="button"
                className="ns-btn-pro"
                style={{ width: '100%' }}
                data-magnetic=""
                onClick={handleCheckout}
                disabled={requesting}
              >
                <Crown size={15} /> {requesting ? 'Starting checkout…' : 'Upgrade with Razorpay'}
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  type="button"
                  className="ns-btn-pro"
                  style={{ width: '100%' }}
                  data-magnetic=""
                  onClick={handleCheckout}
                  disabled={requesting}
                >
                  <Lock size={14} /> {requesting ? 'Checking…' : 'Razorpay Billing (Coming Soon)'}
                </button>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--saas-body)', textAlign: 'center' }}>
                  During beta, administrators can activate Pro access directly on your account.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {catalog && <section className="ns-plan-comparison" data-pro-section="" aria-labelledby="plan-comparison-title">
        <h2 id="plan-comparison-title">Compare features</h2>
        <table aria-labelledby="plan-comparison-title">
          <thead><tr><th scope="col">Feature</th><th scope="col">Free</th><th scope="col">Pro</th></tr></thead>
          <tbody>{[...freeFeatures, ...activeProTools].map(feature => <tr key={feature.key}>
            <th scope="row">{feature.name}</th><td>{feature.tier === 'FREE' ? 'Included' : '—'}</td><td>Included</td>
          </tr>)}</tbody>
        </table>
      </section>}
      <UpcomingRoadmapSection tools={roadmapTools} />

      <div data-pro-section="">
        <p className="text-sm mt-26 row" style={{ gap: 8, color: 'var(--saas-body)' }}>
          <ShieldCheck style={{ width: 15, height: 15, color: 'var(--saas-blue)', flexShrink: 0 }} />
          All Pro entitlements are enforced server-side on every API request.
        </p>
      </div>
    </div>
  );
}
