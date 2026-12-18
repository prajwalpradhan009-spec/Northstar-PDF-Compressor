import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader } from '../components/Loader';
import NorthStarIntelligence from '../components/NorthStarIntelligence';
import { PlanBadge, SubscriptionStatusBanner } from '../components/SubscriptionBadges';
import { getProFeatureIcon } from '../components/ProStudioIcons';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useToast } from '../context/ToastContext';
import { pdfPro } from '../lib/api';
import { downloadBlob, formatBytes } from '../lib/format';
import { useCardPointerFx, useProScrollAnimations } from '../lib/proMotion';
import { ArrowRight, Crown, Download, Lock, Upload } from '../components/icons';

const INLINE_PDF_TOOLS = [
  {
    key: 'pdf_compress_pro',
    name: 'Advanced PDF Compression',
    category: 'pdf',
    description: 'Structural PDF optimization with object-stream compaction and metadata stripping.',
  },
  {
    key: 'pdf_split',
    name: 'PDF Split',
    category: 'pdf',
    description: 'Split a PDF into individual pages or custom page ranges delivered as a ZIP.',
  },
  {
    key: 'pdf_organize',
    name: 'PDF Organize',
    category: 'pdf',
    description: 'Reorder, duplicate, or remove pages within a PDF document.',
  },
  {
    key: 'pdf_rotate',
    name: 'PDF Rotate',
    category: 'pdf',
    description: 'Rotate all pages or selected pages by 90°, 180°, or 270°.',
  },
  {
    key: 'pdf_extract',
    name: 'PDF Extract Pages',
    category: 'pdf',
    description: 'Extract specific pages or ranges into a clean, standalone PDF.',
  },
];

export default function ProTools() {
  const { isAuthenticated, isVerified, loading: authLoading } = useAuth();
  const { catalog, isPro, proFeatures, openUpgradeModal } = useSubscription();
  const { success, error } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const pageRef = useRef(null);
  const pointerFx = useCardPointerFx();

  const initialKey = searchParams.get('tool') || 'pdf_compress_pro';
  const [activeKey, setActiveKey] = useState(
    INLINE_PDF_TOOLS.some((t) => t.key === initialKey) ? initialKey : 'pdf_compress_pro',
  );
  const [file, setFile] = useState(null);
  const [ranges, setRanges] = useState('');
  const [pages, setPages] = useState('all');
  const [angle, setAngle] = useState('90');
  const [order, setOrder] = useState('1');
  const [stripMetadata, setStripMetadata] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Pro Studio — NorthStar';
  }, []);

  const activeProTools = proFeatures.filter((f) => f.implemented && f.enabled);
  const studioCards = proFeatures.length
    ? activeProTools.filter((feature) => feature.category !== 'ai')
    : INLINE_PDF_TOOLS;
  useProScrollAnimations(pageRef, [authLoading, studioCards.length]);

  const activeTool = INLINE_PDF_TOOLS.find((t) => t.key === activeKey) || INLINE_PDF_TOOLS[0];
  const catalogMeta = proFeatures.find((f) => f.key === activeKey);

  const handleCardAction = (feat) => {
    if (!isPro) {
      openUpgradeModal(feat);
      return;
    }
    if (INLINE_PDF_TOOLS.some((t) => t.key === feat.key)) {
      setActiveKey(feat.key);
      setSearchParams({ tool: feat.key });
      document.getElementById('pro-pdf-workbench')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (feat.route) {
      navigate(feat.route);
    }
  };

  const handleAiOpen = (feature) => {
    if (!isAuthenticated) {
      navigate('/signin', { state: { from: feature.route } });
      return;
    }
    if (!isVerified) {
      navigate('/verify-email');
      return;
    }
    if (isPro && feature.implemented && feature.enabled && feature.route) {
      navigate(feature.route);
      return;
    }
    openUpgradeModal(feature);
  };

  const handleRun = async (event) => {
    event.preventDefault();
    if (!isAuthenticated) {
      error('Please sign in to use Pro PDF tools.');
      return;
    }
    if (!isVerified) {
      error('Please verify your email address before processing files.');
      return;
    }
    if (!isPro) {
      openUpgradeModal(catalogMeta || activeTool);
      return;
    }
    if (!file) {
      error('Select a PDF file first.');
      return;
    }

    setBusy(true);
    try {
      const form = new FormData();
      form.append('files', file);

      let res;
      if (activeKey === 'pdf_compress_pro') {
        form.append('stripMetadata', String(stripMetadata));
        res = await pdfPro.compress(form);
      } else if (activeKey === 'pdf_split') {
        if (ranges.trim()) form.append('ranges', ranges.trim());
        res = await pdfPro.split(form);
      } else if (activeKey === 'pdf_rotate') {
        form.append('angle', angle);
        form.append('pages', pages.trim() || 'all');
        res = await pdfPro.rotate(form);
      } else if (activeKey === 'pdf_extract') {
        if (!pages.trim() || pages.trim() === 'all') {
          error('Enter specific pages or ranges to extract (e.g. 1-3,5).');
          setBusy(false);
          return;
        }
        form.append('pages', pages.trim());
        res = await pdfPro.extract(form);
      } else if (activeKey === 'pdf_organize') {
        const parsedOrder = order
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0);
        if (!parsedOrder.length) {
          error('Enter a comma-separated page sequence (e.g. 3,1,2).');
          setBusy(false);
          return;
        }
        form.append('order', JSON.stringify(parsedOrder));
        res = await pdfPro.organize(form);
      }

      downloadBlob(res.blob, res.name);
      success(`Completed ${activeTool.name}: ${res.name}`);
    } catch (err) {
      if (err?.status === 403 && ['PRO_REQUIRED', 'PRO_EXPIRED', 'PRO_PENDING', 'PRO_CANCELLED'].includes(err?.code)) {
        openUpgradeModal(catalogMeta || activeTool);
      }
      error(err?.message || 'Processing failed.');
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div data-surface="silver" className="ns-saas-page account-workspace page page--top center" style={{ paddingTop: '22vh' }}>
        <Loader text="Loading Pro Studio…" size="lg" />
      </div>
    );
  }

  return (
    <div ref={pageRef} data-surface="silver" className="ns-saas-page account-workspace page page--top">
      <div className="page-head" data-pro-section="">
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <span className="ns-premium-pill"><Crown size={12} /> Pro Studio</span>
          {isAuthenticated && <PlanBadge subscription={{ status: isPro ? 'PRO_ACTIVE' : 'FREE', isPro }} />}
        </div>
        <h1 className="page-title" data-pro-reveal="heading" style={{ marginTop: 12 }}>
          NorthStar Pro Studio
        </h1>
        <p className="page-sub" style={{ color: 'var(--saas-body)' }}>
          Choose a tool to start working with your documents and images.
        </p>
      </div>

      {isAuthenticated && <SubscriptionStatusBanner />}

      <div className="ns-pro-grid" data-pro-grid="" style={{ marginBottom: 28 }}>
        {studioCards.map((tool) => {
          const Icon = getProFeatureIcon(tool.key);
          const isPdfInline = INLINE_PDF_TOOLS.some((t) => t.key === tool.key);
          const selected = isPdfInline && tool.key === activeKey;

          return (
            <article
              key={tool.key}
              className={`ns-pro-card ${selected ? 'ns-pro-card--selected' : ''}`}
              data-pro-card=""
              data-category={tool.category || 'pdf'}
              {...pointerFx}
            >
              <div className="ns-pro-card__body">
                <div className="ns-pro-card__head">
                  <span className="ns-pro-card__icon" aria-hidden="true">
                    <Icon size={24} />
                  </span>
                  <div className="ns-pro-card__badges">
                    {isPro ? (
                      <span className="ns-plan-badge ns-plan-badge--pro">
                        <Crown size={11} /> Unlocked
                      </span>
                    ) : (
                      <>
                        <span className="ns-premium-pill"><Crown size={11} /> Pro</span>
                        <span className="ns-lock-chip"><Lock size={11} /> Locked</span>
                      </>
                    )}
                  </div>
                </div>
                <h3 className="ns-pro-card__title">{tool.name}</h3>
                <p className="ns-pro-card__desc">{tool.description}</p>
              </div>

              <div className="ns-pro-card__foot">
                {isPro ? (
                  <button
                    type="button"
                    className="ns-btn-pro ns-btn-pro--sm"
                    style={{ width: '100%' }}
                    data-magnetic=""
                    onClick={() => handleCardAction(tool)}
                  >
                    {selected ? 'Active Below' : isPdfInline ? 'Select Tool' : 'Open Tool'}
                    <ArrowRight size={14} />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="ns-btn-pro ns-btn-pro--sm"
                      style={{ flex: 1 }}
                      data-magnetic=""
                      onClick={() => openUpgradeModal(tool)}
                    >
                      <Lock size={12} /> Upgrade to Pro
                    </button>
                    <button
                      type="button"
                      className="ns-btn-pro ns-btn-pro--outline ns-btn-pro--sm"
                      onClick={() => openUpgradeModal(tool)}
                    >
                      Benefits
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <NorthStarIntelligence
        features={proFeatures}
        catalogLoaded={Boolean(catalog)}
        isPro={isPro}
        isVerified={isVerified}
        onUnlock={openUpgradeModal}
        onOpen={handleAiOpen}
      />

      {/* PDF Workbench */}
      <section
        id="pro-pdf-workbench"
        className="glass-panel"
        data-pro-section=""
        style={{ background: '#FFFFFF', border: '1px solid var(--saas-border)', borderRadius: 18, padding: 28 }}
      >
        <div className="row-between" style={{ marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <span className="ns-premium-pill" style={{ marginBottom: 8 }}>
              <Crown size={11} /> PDF Workbench
            </span>
            <h2 style={{ margin: '0 0 4px', fontSize: '1.3rem', color: 'var(--saas-heading)' }}>
              {activeTool.name}
            </h2>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--saas-body)' }}>
              {activeTool.description}
            </p>
          </div>
          {!isPro && (
            <button
              type="button"
              className="ns-btn-pro ns-btn-pro--sm"
              data-magnetic=""
              onClick={() => openUpgradeModal(catalogMeta || activeTool)}
            >
              <Lock size={12} /> Upgrade to Unlock
            </button>
          )}
        </div>

        <form onSubmit={handleRun} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label htmlFor="pro-pdf-file" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6, color: 'var(--saas-heading)' }}>
              Select PDF file
            </label>
            <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
              <input
                id="pro-pdf-file"
                type="file"
                accept="application/pdf,.pdf"
                style={{ maxWidth: '100%', minWidth: 0 }}
                disabled={!isPro || busy}
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              {file && (
                <span style={{ fontSize: '0.84rem', color: 'var(--saas-body)' }}>
                  {file.name} ({formatBytes(file.size)})
                </span>
              )}
            </div>
          </div>

          {activeKey === 'pdf_compress_pro' && (
            <label className="row" style={{ gap: 8, fontSize: '0.9rem', color: 'var(--saas-body)' }}>
              <input
                type="checkbox"
                checked={stripMetadata}
                disabled={!isPro || busy}
                onChange={(e) => setStripMetadata(e.target.checked)}
              />
              Strip redundant document metadata (title, author, keywords)
            </label>
          )}

          {activeKey === 'pdf_split' && (
            <div>
              <label htmlFor="pro-split-ranges" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6, color: 'var(--saas-heading)' }}>
                Page ranges (optional — leave blank to split every page)
              </label>
              <input
                id="pro-split-ranges"
                className="glass-input"
                placeholder="e.g. 1-2, 3, 4-6"
                value={ranges}
                disabled={!isPro || busy}
                onChange={(e) => setRanges(e.target.value)}
              />
            </div>
          )}

          {activeKey === 'pdf_rotate' && (
            <div className="grid grid-2" style={{ gap: 14 }}>
              <div>
                <label htmlFor="pro-rotate-angle" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6, color: 'var(--saas-heading)' }}>
                  Rotation angle
                </label>
                <select
                  id="pro-rotate-angle"
                  className="glass-input"
                  value={angle}
                  disabled={!isPro || busy}
                  onChange={(e) => setAngle(e.target.value)}
                >
                  <option value="90">90° clockwise</option>
                  <option value="180">180°</option>
                  <option value="270">270° clockwise</option>
                </select>
              </div>
              <div>
                <label htmlFor="pro-rotate-pages" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6, color: 'var(--saas-heading)' }}>
                  Pages (&quot;all&quot; or e.g. 1,3-4)
                </label>
                <input
                  id="pro-rotate-pages"
                  className="glass-input"
                  value={pages}
                  disabled={!isPro || busy}
                  onChange={(e) => setPages(e.target.value)}
                />
              </div>
            </div>
          )}

          {activeKey === 'pdf_extract' && (
            <div>
              <label htmlFor="pro-extract-pages" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6, color: 'var(--saas-heading)' }}>
                Pages to extract (e.g. 1-3, 5)
              </label>
              <input
                id="pro-extract-pages"
                className="glass-input"
                placeholder="1-3, 5"
                value={pages}
                disabled={!isPro || busy}
                onChange={(e) => setPages(e.target.value)}
              />
            </div>
          )}

          {activeKey === 'pdf_organize' && (
            <div>
              <label htmlFor="pro-organize-order" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6, color: 'var(--saas-heading)' }}>
                New page order (comma-separated 1-based page numbers, e.g. 3,1,2)
              </label>
              <input
                id="pro-organize-order"
                className="glass-input"
                placeholder="3, 1, 2"
                value={order}
                disabled={!isPro || busy}
                onChange={(e) => setOrder(e.target.value)}
              />
            </div>
          )}

          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            {isPro ? (
              <button type="submit" className="ns-btn-pro" data-magnetic="" disabled={busy}>
                {busy ? <Upload size={15} /> : <Download size={15} />}
                {busy ? 'Processing…' : `Run ${activeTool.name}`}
              </button>
            ) : (
              <button
                type="button"
                className="ns-btn-pro"
                data-magnetic=""
                onClick={() => openUpgradeModal(catalogMeta || activeTool)}
              >
                <Lock size={14} /> Unlock with NorthStar Pro
              </button>
            )}
            <Link to="/pdf-merge" className="ns-btn-pro ns-btn-pro--outline ns-btn-pro--sm">
              Back to Free PDF Merger
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
