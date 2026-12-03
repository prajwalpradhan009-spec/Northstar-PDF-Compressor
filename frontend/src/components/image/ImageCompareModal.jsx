import { useEffect, useRef, useState } from 'react';
import GlassModal from '../GlassModal';
import { images } from '../../lib/api';
import { exactBytes, formatBytes } from '../../lib/format';
import { AlertCircle, Download, Minus, Plus, RotateCw } from '../icons';

const ZOOM_LEVELS = [
  { label: 'Fit', value: 'fit' },
  { label: '50%', value: 0.5 },
  { label: '100%', value: 1 },
  { label: '200%', value: 2 },
];

export default function ImageCompareModal({
  open,
  onClose,
  sourceItem,
  result,
  originalUrl,
  onDownload,
}) {
  const [viewMode, setViewMode] = useState('side'); // 'side' | 'slider'
  const [zoom, setZoom] = useState('fit'); // 'fit' | number
  const [sliderPos, setSliderPos] = useState(50);

  const leftPaneRef = useRef(null);
  const rightPaneRef = useRef(null);
  const syncFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(syncFrame.current), []);

  const compressedUrl = result && images.outputUrl(result.downloadFilename);
  const [fullscreenError, setFullscreenError] = useState('');
  const [previewError, setPreviewError] = useState(false);

  useEffect(() => {
    if (open) {
      setZoom('fit');
      setSliderPos(50);
    }
  }, [open, result?.id]);

  if (!result || !sourceItem) return null;

  const syncScroll = (sourceRef, targetRef) => {
    if (syncFrame.current || !sourceRef.current || !targetRef.current) return;
    const from = sourceRef.current;
    const to = targetRef.current;
    to.scrollLeft = from.scrollLeft / Math.max(1, from.scrollWidth - from.clientWidth) * (to.scrollWidth - to.clientWidth);
    to.scrollTop = from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight) * (to.scrollHeight - to.clientHeight);
    syncFrame.current = requestAnimationFrame(() => {
      syncFrame.current = 0;
    });
  };

  const stepZoom = (delta) => {
    const numeric = zoom === 'fit' ? 1 : zoom;
    const next = Math.min(3, Math.max(0.25, Number((numeric + delta).toFixed(2))));
    setZoom(next);
  };

  const numericZoom = typeof zoom === 'number' ? zoom : null;
  const imgStyle = numericZoom
    ? {
        width: `${Math.round(result.width * numericZoom)}px`,
        height: `${Math.round(result.height * numericZoom)}px`,
        maxWidth: 'none',
        maxHeight: 'none',
      }
    : undefined;

  return (
    <GlassModal open={open} onClose={onClose} labelledBy="compare-modal-title">
      <div className="ic-compare-modal">
        <div className="ic-compare-header">
          <div>
            <p className="studio-kicker" style={{ marginBottom: 4 }}>
              <span className="kicker-rule" /> BEFORE &amp; AFTER INSPECTION
            </p>
            <h2 id="compare-modal-title" style={{ fontSize: '1.2rem' }}>{result.name}</h2>
          </div>

          <div className="ic-compare-controls">
            {document.fullscreenEnabled && <button className="ic-preset-btn" onClick={async event => {
              try {
                if (document.fullscreenElement) await document.exitFullscreen();
                else await event.currentTarget.closest('[role="dialog"]').requestFullscreen();
              } catch { setFullscreenError('Fullscreen is unavailable in this window.'); }
            }}>Toggle fullscreen</button>}
            {fullscreenError && <span role="alert">{fullscreenError}</span>}
            <div className="seg" role="group" aria-label="Comparison layout">
              <button
                type="button"
                className={`seg-btn${viewMode === 'side' ? ' active' : ''}`}
                aria-pressed={viewMode === 'side'}
                onClick={() => setViewMode('side')}
              >
                Side-by-Side
              </button>
              <button
                type="button"
                className={`seg-btn${viewMode === 'slider' ? ' active' : ''}`}
                aria-pressed={viewMode === 'slider'}
                onClick={() => setViewMode('slider')}
              >
                Split Slider
              </button>
            </div>

            <div className="ic-zoom-bar" role="group" aria-label="Synchronized zoom">
              <button type="button" className="icon-btn" onClick={() => stepZoom(-0.25)} aria-label="Zoom out" title="Zoom out">
                <Minus />
              </button>
              {ZOOM_LEVELS.map((z) => (
                <button
                  key={z.label}
                  type="button"
                  className={`ic-preset-btn${zoom === z.value ? ' active' : ''}`}
                  onClick={() => setZoom(z.value)}
                >
                  {z.label}
                </button>
              ))}
              <button type="button" className="icon-btn" onClick={() => stepZoom(0.25)} aria-label="Zoom in" title="Zoom in">
                <Plus />
              </button>
              <button type="button" className="icon-btn" onClick={() => setZoom('fit')} aria-label="Reset zoom" title="Reset zoom">
                <RotateCw />
              </button>
            </div>
          </div>
        </div>

        {/* Metrics strip */}
        <div className="ic-compare-stats">
          <div className="ic-stat-chip">
            <span>Original</span>
            <strong>{formatBytes(result.originalSize)}</strong>
            <small>{exactBytes(result.originalSize)} · {result.originalWidth}×{result.originalHeight}px</small>
          </div>
          <div className="ic-stat-chip">
            <span>Compressed ({result.format.toUpperCase()})</span>
            <strong>{formatBytes(result.compressedSize)}</strong>
            <small>{exactBytes(result.compressedSize)} · {result.width}×{result.height}px</small>
          </div>
          <div className="ic-stat-chip">
            <span>Saved · Time</span>
            <strong style={{ color: result.savedPercent > 0 ? 'var(--green)' : 'var(--amber)' }}>
              {result.savedPercent}%
            </strong>
            <small>{result.durationMs} ms · {formatBytes(Math.abs(result.savedBytes))} {result.savedBytes < 0 ? "larger" : "saved"} {result.qualityUsed != null && `· Encoder quality ${result.qualityUsed}`}</small>
          </div>
          {result.ssim && (
            <div className="ic-stat-chip">
              <span>Estimated similarity (SSIM)</span>
              <strong>{result.ssim.percent}%</strong>
              <small>{result.ssim.label}</small>
            </div>
          )}
        </div>

        {previewError && <p role="alert">Preview unavailable. The temporary output may have expired.</p>}
        {result.warning && (
          <div className="form-alert mb-14" role="status">
            <AlertCircle />
            <span>{result.warning}</span>
          </div>
        )}

        {/* Comparison Viewport */}
        {viewMode === 'side' ? (
          <div className="ic-side-grid">
            <div className="ic-side-col">
              <div className="ic-pane-label">
                <span>Before (Original · {result.originalFormat?.toUpperCase()})</span>
                <span>{formatBytes(result.originalSize)}</span>
              </div>
              <div
                ref={leftPaneRef}
                className={`ic-viewport ic-checkerboard${numericZoom ? ' ic-viewport--scroll' : ''}`}
                onScroll={() => syncScroll(leftPaneRef, rightPaneRef)}
              >
                <img src={originalUrl} alt={`Original ${result.originalName}`} style={numericZoom ? { ...imgStyle, width: result.originalWidth * numericZoom, height: result.originalHeight * numericZoom } : undefined} />
              </div>
            </div>

            <div className="ic-side-col">
              <div className="ic-pane-label">
                <span>After (Compressed · {result.format.toUpperCase()})</span>
                <span>{formatBytes(result.compressedSize)}</span>
              </div>
              <div
                ref={rightPaneRef}
                className={`ic-viewport ic-checkerboard${numericZoom ? ' ic-viewport--scroll' : ''}`}
                onScroll={() => syncScroll(rightPaneRef, leftPaneRef)}
              >
                {compressedUrl && (
                  <img src={compressedUrl} onError={() => setPreviewError(true)} alt={`Compressed ${result.name}`} style={imgStyle} />
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="ic-slider-wrap">
            <div className="ic-split-scroll">
            <div className="ic-slider-stage ic-checkerboard" style={numericZoom ? {
              width: result.width * numericZoom, height: result.height * numericZoom,
            } : undefined}>
              {compressedUrl && (
                <img
                  src={compressedUrl} onError={() => setPreviewError(true)}
                  alt={`Compressed ${result.name}`}
                  className="ic-slider-img"
                  style={imgStyle}
                />
              )}
              <div
                className="ic-slider-overlay"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                <img
                  src={originalUrl}
                  alt={`Original ${result.originalName}`}
                  className="ic-slider-img"
                  style={imgStyle}
                />
              </div>
              <div className="ic-slider-divider" style={{ left: `${sliderPos}%` }} aria-hidden="true">
                <span className="ic-slider-knob">↔</span>
              </div>
              <span className="ic-tag ic-tag--left">Original</span>
              <span className="ic-tag ic-tag--right">Compressed</span>
            </div>

            </div>
            <div className="ic-slider-range-row">
              <label htmlFor="ic-wipe-range" className="text-sm text-soft">Comparison split ({sliderPos}%)</label>
              <input
                id="ic-wipe-range"
                type="range"
                min="0"
                max="100"
                value={sliderPos}
                onChange={(e) => setSliderPos(Number(e.target.value))}
                style={{ '--fill': `${sliderPos}%`, flex: 1 }}
              />
            </div>
          </div>
        )}

        <div className="action-row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          <button type="button" className="glass-button glass-button--ghost" onClick={onClose}>
            Close
          </button>
          <button type="button" className="glass-button" onClick={() => onDownload(result)}>
            <Download /> Download {result.name}
          </button>
        </div>
      </div>
    </GlassModal>
  );
}
