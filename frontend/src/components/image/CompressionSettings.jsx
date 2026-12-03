import { Info, Settings as SettingsIcon } from '../icons';

export const COMPRESSION_MODES = [
  {
    value: 'high',
    label: 'High Quality',
    rangeLabel: '90–95%',
    min: 90,
    max: 95,
    defaultQuality: 92,
    hint: 'Preserve fine detail with high-quality encoding.',
  },
  {
    value: 'balanced',
    label: 'Balanced',
    rangeLabel: '80–85%',
    min: 80,
    max: 85,
    defaultQuality: 82,
    hint: 'Smart balance between crisp visual detail and genuine byte savings.',
  },
  {
    value: 'small',
    label: 'Small Size',
    rangeLabel: '65–75%',
    min: 65,
    max: 75,
    defaultQuality: 70,
    hint: 'Stronger compression for web uploads and strict size limits.',
  },
  {
    value: 'custom',
    label: 'Custom Quality',
    rangeLabel: '1–100%',
    min: 1,
    max: 100,
    defaultQuality: 80,
    hint: 'Set any exact quality level from 1% to 100%.',
  },
];

export const OUTPUT_FORMATS = [
  { value: 'original', label: 'Original' },
  { value: 'jpeg', label: 'JPEG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WEBP' },
  { value: 'avif', label: 'AVIF' },
];

export const TARGET_PRESETS = [
  { label: '20 KB', size: '20', unit: 'kb' },
  { label: '50 KB', size: '50', unit: 'kb' },
  { label: '100 KB', size: '100', unit: 'kb' },
  { label: '200 KB', size: '200', unit: 'kb' },
  { label: '500 KB', size: '500', unit: 'kb' },
  { label: '1 MB', size: '1', unit: 'mb' },
  { label: '2 MB', size: '2', unit: 'mb' },
  { label: '5 MB', size: '5', unit: 'mb' },
];

export default function CompressionSettings({
  resize = false,
  settings,
  onPatch,
  onReset,
  busy = false,
  maxDimension = 8000,
  primaryAspectRatio = null,
  sourceFormats = [],
}) {
  const formats = settings.format === 'original' ? sourceFormats : [settings.format];
  const canToggleLossless = formats.some(format => ['webp', 'avif'].includes(format));
  const canSetQuality = !formats.length || formats.some(format => format !== 'png'
    && !(settings.lossless && ['webp', 'avif'].includes(format)));
  const activeMode = COMPRESSION_MODES.find((m) => m.value === settings.mode) || COMPRESSION_MODES[0];
  const fillPct = ((settings.quality - activeMode.min) / Math.max(1, activeMode.max - activeMode.min)) * 100;

  const handleModeSelect = (modeObj) => {
    onPatch({
      mode: modeObj.value,
      quality: modeObj.defaultQuality,
    });
  };

  const handleWidthChange = (raw) => {
    if (raw === '') {
      onPatch({ maxWidth: 'original', ...(settings.lockAspectRatio ? { maxHeight: 'original' } : {}) });
      return;
    }
    const parsed = Math.min(maxDimension, Math.max(1, Math.round(Number(raw) || 0)));
    if (!parsed) return;
    if (settings.lockAspectRatio && primaryAspectRatio) {
      const coupledH = Math.min(maxDimension, Math.max(1, Math.round(parsed / primaryAspectRatio)));
      onPatch({ maxWidth: parsed, maxHeight: coupledH });
    } else {
      onPatch({ maxWidth: parsed });
    }
  };

  const handleHeightChange = (raw) => {
    if (raw === '') {
      onPatch({ maxHeight: 'original', ...(settings.lockAspectRatio ? { maxWidth: 'original' } : {}) });
      return;
    }
    const parsed = Math.min(maxDimension, Math.max(1, Math.round(Number(raw) || 0)));
    if (!parsed) return;
    if (settings.lockAspectRatio && primaryAspectRatio) {
      const coupledW = Math.min(maxDimension, Math.max(1, Math.round(parsed * primaryAspectRatio)));
      onPatch({ maxHeight: parsed, maxWidth: coupledW });
    } else {
      onPatch({ maxHeight: parsed });
    }
  };

  return (
    <div className="glass glass-card mt-26 ic-settings-panel">
      <div className="row-between mb-20">
        <h2 className="row" style={{ fontSize: '1.05rem', gap: 9 }}>
          <SettingsIcon style={{ width: 18, height: 18, color: 'var(--blue)' }} />
          {resize ? 'Resize & Target Size Settings' : 'Compression Settings'}
        </h2>
        <button
          type="button"
          className="glass-button glass-button--ghost glass-button--sm"
          onClick={onReset}
          disabled={busy}
        >
          Reset settings
        </button>
      </div>

      {/* Mode cards */}
      <div className="ic-mode-section mb-20">
        <span className="setting-name" id="ic-mode-label">Compression mode</span>
        <div className="ic-mode-grid" role="group" aria-labelledby="ic-mode-label">
          {COMPRESSION_MODES.map((m) => {
            const active = settings.mode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                className={`ic-mode-card${active ? ' active' : ''}`}
                aria-pressed={active}
                disabled={busy || !canSetQuality}
                onClick={() => handleModeSelect(m)}
              >
                <div className="ic-mode-top">
                  <strong>{m.label}</strong>
                  <span className="ic-mode-badge">{m.rangeLabel}</span>
                </div>
                <span className="ic-mode-desc">{m.hint}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="settings-grid">
        {/* Quality slider within active mode */}
        <div className="setting">
          <div className="setting-head">
            <label className="setting-name" htmlFor="quality-range">
              Quality ({activeMode.label})
            </label>
            <span className="setting-value">{settings.quality}%</span>
          </div>
          <input
            id="quality-range"
            type="range"
            min={activeMode.min}
            max={activeMode.max}
            step="1"
            value={settings.quality}
            disabled={busy || !canSetQuality}
            onChange={(e) => onPatch({ quality: Number(e.target.value) })}
            style={{ '--fill': `${Math.max(0, Math.min(100, fillPct))}%` }}
            aria-describedby="quality-help"
          />
          <div className="range-scale" aria-hidden="true">
            <span>{activeMode.min}%</span>
            <span>{Math.round((activeMode.min + activeMode.max) / 2)}%</span>
            <span>{activeMode.max}%</span>
          </div>
          <p id="quality-help" className="text-dim text-sm" style={{ fontSize: '0.76rem' }}>
            PNG uses lossless Oxipng optimization by default; JPEG uses MozJPEG.
          </p>
        </div>

        {/* Output format */}
        <div className="setting">
          <div className="setting-head">
            <span className="setting-name" id="format-label">Output format</span>
          </div>
          <div className="seg" role="group" aria-labelledby="format-label">
            {OUTPUT_FORMATS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`seg-btn${settings.format === opt.value ? ' active' : ''}`}
                aria-pressed={settings.format === opt.value}
                disabled={busy}
                onClick={() => onPatch({ format: opt.value })}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {settings.format === 'jpeg' ? (
            <div className="row mt-6" style={{ gap: 8 }}>
              <label htmlFor="jpeg-bg-picker" className="text-dim text-sm" style={{ fontSize: '0.76rem' }}>
                Alpha fill for transparent images:
              </label>
              <input
                id="jpeg-bg-picker"
                type="color"
                value={settings.background || '#ffffff'}
                disabled={busy}
                onChange={(e) => onPatch({ background: e.target.value })}
                aria-label="JPEG background color for transparent images"
                style={{ width: 28, height: 22, border: 0, background: 'transparent', cursor: 'pointer' }}
              />
            </div>
          ) : (
            <p className="text-dim text-sm" style={{ fontSize: '0.76rem' }}>
              Transparency is preserved for PNG, WebP and AVIF.
            </p>
          )}
        </div>

        {/* Target size (KB / MB) */}
        <div className="setting">
          <div className="setting-head">
            <label className="setting-name" htmlFor="max-output-size">Target file size (optional)</label>
            {settings.maxOutputSize && (
              <button
                type="button"
                className="ic-clear-pill"
                onClick={() => onPatch({ maxOutputSize: '' })}
                disabled={busy}
              >
                Clear
              </button>
            )}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <input
              id="max-output-size"
              type="number"
              className="glass-input"
              min="1"
              max={settings.outputSizeUnit === 'mb' ? '100' : '100000'}
              step="any"
              placeholder="No target limit"
              value={settings.maxOutputSize}
              disabled={busy}
              onChange={(e) => onPatch({ maxOutputSize: e.target.value })}
              aria-describedby="max-output-size-help"
            />
            <select
              className="glass-input"
              style={{ width: 92 }}
              value={settings.outputSizeUnit}
              disabled={busy}
              onChange={(e) => onPatch({ outputSizeUnit: e.target.value })}
              aria-label="Target file size unit"
            >
              <option value="kb">KB</option>
              <option value="mb">MB</option>
            </select>
          </div>
          <div className="ic-preset-row" role="group" aria-label="Target size presets">
            {TARGET_PRESETS.map((p) => {
              const active = String(settings.maxOutputSize) === p.size && settings.outputSizeUnit === p.unit;
              return (
                <button
                  key={p.label}
                  type="button"
                  className={`ic-preset-btn${active ? ' active' : ''}`}
                  aria-pressed={active}
                  disabled={busy}
                  onClick={() => onPatch({ maxOutputSize: p.size, outputSizeUnit: p.unit })}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <p id="max-output-size-help" className="text-dim text-sm" style={{ fontSize: '0.75rem' }}>
            1 KB = 1,000 bytes. 1 MB = 1,000,000 bytes. Custom Quality keeps your selected quality when targeting a size.
          </p>
        </div>

        {/* Dimensions / Optional Resizing */}
        <div className="setting">
          <div className="setting-head">
            <span className="setting-name">Dimensions</span>
            <label className="check-row text-sm" style={{ fontSize: '0.78rem' }}>
              <input
                type="checkbox"
                checked={settings.preserveDimensions}
                disabled={busy}
                onChange={(e) => {
                  const preserve = e.target.checked;
                  onPatch({
                    preserveDimensions: preserve,
                    ...(preserve ? { maxWidth: 'original', maxHeight: 'original' } : {}),
                  });
                }}
              />
              <span>Preserve original</span>
            </label>
          </div>

          {!settings.preserveDimensions ? (
            <>
              <div className="row" style={{ gap: 8 }}>
                <input
                  type="number"
                  className="glass-input"
                  min="1"
                  max={maxDimension}
                  placeholder="Max width (px)"
                  aria-label="Width in pixels"
                  value={settings.maxWidth === 'original' ? '' : settings.maxWidth}
                  disabled={busy}
                  onChange={(e) => handleWidthChange(e.target.value)}
                />
                <input
                  type="number"
                  className="glass-input"
                  min="1"
                  max={maxDimension}
                  placeholder="Max height (px)"
                  aria-label="Height in pixels"
                  value={settings.maxHeight === 'original' ? '' : settings.maxHeight}
                  disabled={busy}
                  onChange={(e) => handleHeightChange(e.target.value)}
                />
              </div>
              <label className="check-row text-sm" style={{ fontSize: '0.78rem' }}>
                <input
                  type="checkbox"
                  checked={settings.lockAspectRatio}
                  disabled={busy}
                  onChange={(e) => onPatch({ lockAspectRatio: e.target.checked })}
                />
                <span>Lock aspect ratio (never upscale)</span>
              </label>
            </>
          ) : (
            <p className="text-dim text-sm" style={{ fontSize: '0.76rem' }}>
              Original pixel dimensions are kept untouched for maximum sharpness.
            </p>
          )}
        </div>
      </div>

      {/* Quality & Safety toggles */}
      <div className="ic-advanced-row mt-20">
        <label className="check-row text-sm"><input type="checkbox" checked={(formats.length > 0 && formats.every(format => format === 'png')) || (canToggleLossless && settings.lossless)}
          disabled={busy || !canToggleLossless} onChange={e => onPatch({ lossless: e.target.checked })} />
          Lossless encoding (PNG always, WebP and AVIF optional)</label>
        <label className="check-row text-sm">
          <input
            type="checkbox"
            checked={settings.computeSsim}
            disabled={busy}
            onChange={(e) => onPatch({ computeSsim: e.target.checked })}
          />
          <span>Estimate structural similarity (SSIM)</span>
        </label>

        <label className="check-row text-sm">
          <input
            type="checkbox"
            checked={settings.preserveMetadata}
            disabled={busy}
            onChange={(e) => onPatch({ preserveMetadata: e.target.checked })}
          />
          <span>Preserve EXIF metadata (orientation is always applied)</span>
        </label>

        {settings.maxOutputSize && (
          <label className="check-row text-sm">
            <input
              type="checkbox"
              checked={settings.allowResizeForTarget}
              disabled={busy}
              onChange={(e) => onPatch({ allowResizeForTarget: e.target.checked })}
            />
            <span>Allow dimension scaling only if quality floor cannot hit target</span>
          </label>
        )}
      </div>

      <p className="text-dim text-sm mt-14 row" style={{ gap: 7, fontSize: '0.78rem' }}>
        <Info style={{ width: 14, height: 14, flexShrink: 0 }} />
        Output suffix is optional (e.g. <code style={{ fontSize: '0.76rem' }}>compressed</code> creates <code style={{ fontSize: '0.76rem' }}>photo_compressed.jpg</code>).
        <input
          type="text"
          className="glass-input ic-suffix-input"
          placeholder="Suffix (optional)"
          maxLength={24}
          value={settings.filenameSuffix || ''}
          disabled={busy}
          aria-label="Output filename suffix"
          onChange={(e) => onPatch({ filenameSuffix: e.target.value.replace(/[^a-zA-Z0-9_-]/g, '') })}
        />
      </p>
    </div>
  );
}
