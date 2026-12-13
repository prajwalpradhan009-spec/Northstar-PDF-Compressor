import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Reveal from '../components/Reveal';
import { Loader } from '../components/Loader';
import { PlanBadge, SubscriptionStatusBanner } from '../components/SubscriptionBadges';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useToast } from '../context/ToastContext';
import { pdfPro } from '../lib/api';
import { downloadBlob, formatBytes } from '../lib/format';
import {
  Crown, Download, FileText, Layers, Lock, RotateCw, Scissors, Sliders, Upload,
} from '../components/icons';

const PRO_PDF_TOOLS = [
  {
    key: 'pdf_compress_pro',
    title: 'Advanced PDF Compression',
    icon: Sliders,
    desc: 'Compact PDF object streams and strip redundant metadata.',
  },
  {
    key: 'pdf_split',
    title: 'PDF Split',
    icon: Scissors,
    desc: 'Split a PDF into individual pages or custom page ranges (ZIP).',
  },
  {
    key: 'pdf_organize',
    title: 'PDF Organize',
    icon: Layers,
    desc: 'Reorder, duplicate, or remove pages in any sequence.',
  },
  {
    key: 'pdf_rotate',
    title: 'PDF Rotate',
    icon: RotateCw,
    desc: 'Rotate all or selected pages by 90°, 180°, or 270°.',
  },
  {
    key: 'pdf_extract',
    title: 'PDF Extract Pages',
    icon: FileText,
    desc: 'Extract specific pages or ranges into a standalone PDF.',
  },
];

export default function ProTools() {
  const { isAuthenticated, isVerified, loading: authLoading } = useAuth();
  const { isPro, proFeatures, openUpgradeModal } = useSubscription();
  const { success, error } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialKey = searchParams.get('tool') || 'pdf_compress_pro';
  const [activeKey, setActiveKey] = useState(
    PRO_PDF_TOOLS.some((t) => t.key === initialKey) ? initialKey : 'pdf_compress_pro',
  );
  const [file, setFile] = useState(null);
  const [ranges, setRanges] = useState('');
  const [pages, setPages] = useState('all');
  const [angle, setAngle] = useState('90');
  const [order, setOrder] = useState('1');
  const [stripMetadata, setStripMetadata] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Pro PDF Studio — NorthStar';
  }, []);

  const activeTool = PRO_PDF_TOOLS.find((t) => t.key === activeKey) || PRO_PDF_TOOLS[0];
  const catalogMeta = proFeatures.find((f) => f.key === activeKey);

  const selectTool = (key) => {
    setActiveKey(key);
    setSearchParams({ tool: key });
    if (!isPro) {
      const feat = proFeatures.find((f) => f.key === key) || PRO_PDF_TOOLS.find((t) => t.key === key);
      openUpgradeModal(feat);
    }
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
      success(`Completed ${activeTool.title}: ${res.name}`);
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
      <div data-surface="silver" className="account-workspace page page--top center" style={{ paddingTop: '22vh' }}>
        <Loader text="Loading Pro Studio…" size="lg" />
      </div>
    );
  }

  return (
    <div data-surface="silver" className="account-workspace page page--top">
      <Reveal className="page-head">
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <span className="ns-premium-pill"><Crown size={12} /> Pro Studio</span>
          {isAuthenticated && <PlanBadge subscription={{ status: isPro ? 'PRO_ACTIVE' : 'FREE', isPro }} />}
        </div>
        <h1 className="page-title" style={{ marginTop: 10 }}>Pro PDF Studio</h1>
        <p className="page-sub">
          Advanced PDF optimization, splitting, rotation, page extraction, and organization.
        </p>
      </Reveal>

      {isAuthenticated && <SubscriptionStatusBanner />}

      <div className="ns-tools-grid" style={{ marginBottom: 24 }}>
        {PRO_PDF_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const selected = tool.key === activeKey;
          return (
            <button
              key={tool.key}
              type="button"
              onClick={() => selectTool(tool.key)}
              className={`ns-pro-card ${!isPro ? 'ns-pro-card--locked' : ''}`}
              style={{
                cursor: 'pointer',
                borderColor: selected ? '#1d4ed8' : undefined,
                boxShadow: selected ? '0 0 0 2px rgba(29,78,216,0.22)' : undefined,
              }}
            >
              <div>
                <div className="ns-pro-card__head">
                  <span className="ns-pro-card__icon"><Icon size={18} /></span>
                  {isPro ? (
                    <span className="ns-plan-badge ns-plan-badge--pro"><Crown size={11} /> Pro</span>
                  ) : (
                    <span className="ns-lock-chip"><Lock size={11} /> Locked</span>
                  )}
                </div>
                <h3 className="ns-pro-card__title" style={{ marginTop: 10 }}>{tool.title}</h3>
                <p className="ns-pro-card__desc">{tool.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      <Reveal className="glass-panel">
        <div className="row-between" style={{ marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontSize: '1.2rem' }}>{activeTool.title}</h2>
            <p style={{ margin: 0, fontSize: '0.88rem', color: '#475569' }}>{activeTool.desc}</p>
          </div>
          {!isPro && (
            <button
              type="button"
              className="ns-btn-pro ns-btn-pro--sm"
              onClick={() => openUpgradeModal(catalogMeta || activeTool)}
            >
              <Lock size={12} /> Upgrade to Unlock
            </button>
          )}
        </div>

        <form onSubmit={handleRun} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label htmlFor="pro-pdf-file" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6 }}>
              Select PDF file
            </label>
            <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
              <input
                id="pro-pdf-file"
                type="file"
                accept="application/pdf,.pdf"
                disabled={!isPro || busy}
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              {file && (
                <span style={{ fontSize: '0.84rem', color: '#475569' }}>
                  {file.name} ({formatBytes(file.size)})
                </span>
              )}
            </div>
          </div>

          {activeKey === 'pdf_compress_pro' && (
            <label className="row" style={{ gap: 8, fontSize: '0.9rem' }}>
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
              <label htmlFor="pro-split-ranges" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6 }}>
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
                <label htmlFor="pro-rotate-angle" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6 }}>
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
                <label htmlFor="pro-rotate-pages" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6 }}>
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
              <label htmlFor="pro-extract-pages" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6 }}>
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
              <label htmlFor="pro-organize-order" style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', marginBottom: 6 }}>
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
              <button type="submit" className="ns-btn-pro" disabled={busy}>
                {busy ? <Upload size={15} /> : <Download size={15} />}
                {busy ? 'Processing…' : `Run ${activeTool.title}`}
              </button>
            ) : (
              <button
                type="button"
                className="ns-btn-pro"
                onClick={() => openUpgradeModal(catalogMeta || activeTool)}
              >
                <Lock size={14} /> Unlock with NorthStar Pro
              </button>
            )}
            <Link to="/pdf-merge" className="glass-button glass-button--ghost glass-button--sm">
              Back to Free PDF Merger
            </Link>
          </div>
        </form>
      </Reveal>
    </div>
  );
}
