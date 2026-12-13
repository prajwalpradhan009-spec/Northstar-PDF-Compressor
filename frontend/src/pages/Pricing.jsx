import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Reveal from '../components/Reveal';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useToast } from '../context/ToastContext';
import { subscription as subApi } from '../lib/api';
import { formatDate } from '../lib/format';
import { ArrowRight, CheckCircle2, Crown, Lock, ShieldCheck, Sparkle } from '../components/icons';
import { PlanBadge } from '../components/SubscriptionBadges';

export default function Pricing() {
  const { isAuthenticated } = useAuth();
  const { catalog, freeFeatures, proFeatures, subscription, isPro } = useSubscription();
  const { info } = useToast();
  const [billing, setBilling] = useState('monthly');
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    document.title = 'Pricing — NorthStar Free & Pro';
  }, []);

  const proMonthly = catalog?.plans?.PRO?.priceMonthlyInr ?? 299;
  const proAnnual = catalog?.plans?.PRO?.priceAnnualInr ?? 2499;
  const gatewayEnabled = Boolean(catalog?.paymentGateway?.enabled);

  const activeProTools = proFeatures.filter((f) => f.implemented);
  const roadmapTools = proFeatures.filter((f) => !f.implemented);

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
    <div data-surface="silver" className="account-workspace page page--top">
      <Reveal className="page-head">
        <p className="eyebrow">Plans & Pricing</p>
        <h1 className="page-title">Simple Free &amp; Pro access</h1>
        <p className="page-sub">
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
              Monthly
            </button>
            <button
              type="button"
              className={billing === 'annual' ? 'active' : ''}
              onClick={() => setBilling('annual')}
            >
              Annual (Save 30%)
            </button>
          </div>
          {isAuthenticated && <PlanBadge subscription={subscription} />}
        </div>
      </Reveal>

      <div className="ns-pricing-grid">
        {/* Free Plan */}
        <Reveal className="ns-price-card" delay={40}>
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
              <Link to="/dashboard" className="glass-button glass-button--ghost" style={{ width: '100%', justifyContent: 'center' }}>
                Go to Dashboard <ArrowRight size={15} />
              </Link>
            ) : (
              <Link to="/signup" className="glass-button glass-button--ghost" style={{ width: '100%', justifyContent: 'center' }}>
                Create Free Account <ArrowRight size={15} />
              </Link>
            )}
          </div>
        </Reveal>

        {/* Pro Plan */}
        <Reveal className="ns-price-card ns-price-card--pro" delay={90}>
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
            {activeProTools.map((f) => (
              <li key={f.key}>
                <CheckCircle2 size={16} style={{ color: '#1d4ed8', flexShrink: 0 }} />
                <span><strong>{f.name}</strong></span>
              </li>
            ))}
          </ul>

          <div style={{ marginTop: 'auto', paddingTop: 12 }}>
            {isPro ? (
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <Link to="/pro-tools" className="ns-btn-pro" style={{ width: '100%' }}>
                  <Crown size={15} /> Open Pro Tools
                  <ArrowRight size={15} />
                </Link>
                <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#475569' }}>
                  Active until {subscription?.expiresAt ? formatDate(subscription.expiresAt) : 'further notice'}.
                </p>
              </div>
            ) : !isAuthenticated ? (
              <Link to="/signin" state={{ from: '/pricing' }} className="ns-btn-pro" style={{ width: '100%' }}>
                Sign in to Upgrade <ArrowRight size={15} />
              </Link>
            ) : gatewayEnabled ? (
              <button
                type="button"
                className="ns-btn-pro"
                style={{ width: '100%' }}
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
                  onClick={handleCheckout}
                  disabled={requesting}
                >
                  <Lock size={14} /> {requesting ? 'Checking…' : 'Razorpay Billing (Coming Soon)'}
                </button>
                <p style={{ margin: 0, fontSize: '0.8rem', color: '#475569', textAlign: 'center' }}>
                  During beta, administrators can activate Pro access directly on your account.
                </p>
              </div>
            )}
          </div>
        </Reveal>
      </div>

      {/* Roadmap / In-Development Tools (transparently marked, never shown as operational) */}
      {roadmapTools.length > 0 && (
        <Reveal className="glass-panel" style={{ marginTop: 28 }} delay={120}>
          <div className="row-between" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <h2 className="row" style={{ margin: 0, fontSize: '1.15rem', gap: 8 }}>
              <Sparkle size={18} style={{ color: '#1d4ed8' }} />
              Pro Roadmap (In Development)
            </h2>
            <span className="ns-plan-badge ns-plan-badge--soon">Not Yet Released</span>
          </div>
          <p style={{ margin: '0 0 16px', fontSize: '0.88rem', color: '#475569' }}>
            These upcoming Pro capabilities are in active development and are locked until they pass full verification:
          </p>
          <div className="ns-tools-grid">
            {roadmapTools.map((tool) => (
              <div
                key={tool.key}
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: '#f8fafc',
                  border: '1px dashed #cbd5e1',
                }}
              >
                <div className="row-between" style={{ gap: 8 }}>
                  <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>{tool.name}</strong>
                  <span className="ns-plan-badge ns-plan-badge--soon">Soon</span>
                </div>
                <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#64748b' }}>{tool.description}</p>
              </div>
            ))}
          </div>
        </Reveal>
      )}

      <Reveal delay={140}>
        <p className="text-dim text-sm mt-26 row" style={{ gap: 8 }}>
          <ShieldCheck style={{ width: 15, height: 15, color: '#1d4ed8', flexShrink: 0 }} />
          All Pro entitlements are enforced server-side on every API request.
        </p>
      </Reveal>
    </div>
  );
}
