import { exactBytes, formatBytes } from '../../lib/format';
import { AlertCircle, Download, Eye, FileImage, X } from '../icons';

export default function ImageResultList({
  images,
  previewsMap,
  resultFor,
  errorFor,
  busy,
  onCompare,
  onDownloadOne,
  onRemove,
  onReplace,
  onRename,
  onRetryWithOption,
}) {
  return (
    <ul className="file-list" aria-label="Images queued for compression">
      {images.map((item) => {
        const result = resultFor(item.id);
        const fileError = errorFor(item.id);
        const url = previewsMap.get(item.id);

        return (
          <li key={item.id} className={`file-row ic-file-row${fileError ? ' ic-file-row--err' : ''}`}>
            <span className="file-thumb ic-checkerboard" aria-hidden="true">
              {url ? <img src={url} alt="" loading="lazy" /> : <FileImage />}
            </span>

            <div className="file-meta">
              <span className="file-name" title={item.name}>{item.name}</span>
              <span className="file-sub">
                <span>{(item.file.type.split('/')[1] || item.name.split('.').pop()).toUpperCase()}</span>
                <span>Original {formatBytes(item.size)} ({exactBytes(item.size)})</span>
                {item.width ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{item.width}×{item.height}px</span>
                  </>
                ) : null}
                {result && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span style={{ color: 'var(--text-soft)', fontWeight: 600 }}>
                      → {result.width}×{result.height}px · {formatBytes(result.compressedSize)} ({result.format.toUpperCase()})
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{result.durationMs} ms</span>
                    {result.ssim && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>SSIM {result.ssim.percent}%</span>
                      </>
                    )}
                  </>
                )}
              </span>

              {result && <label className="ic-rename">Download name <input key={result.id} defaultValue={result.name}
                maxLength={110} disabled={busy} onBlur={event => {
                  const ext = result.name.split('.').pop();
                  const base = event.target.value.trim().replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/^\.+/, '');
                  event.target.value = base ? base + '.' + ext : result.name;
                  onRename(item.id, event.target.value);
                }} /></label>}
              {fileError && (
                <span className="ic-inline-error" role="alert">
                  <AlertCircle size={13} /> {fileError.error}
                </span>
              )}

              {result?.warning && (
                <div className="ic-inline-warn" role="status">
                  <span>{result.warning}</span>
                  {result.targetSizeMet === false && <div className="ic-warn-actions">
                    <button
                      type="button"
                      className="ic-preset-btn"
                      onClick={() => onRetryWithOption(item.id, { format: 'webp' })}
                      disabled={busy}
                    >
                      Try WebP
                    </button>
                    <button
                      type="button"
                      className="ic-preset-btn"
                      onClick={() => onRetryWithOption(item.id, { format: 'avif' })}
                      disabled={busy}
                    >
                      Try AVIF
                    </button>
                    <button
                      type="button"
                      className="ic-preset-btn"
                      onClick={() => onRetryWithOption(item.id, { allowResizeForTarget: true })}
                      disabled={busy}
                    >
                      Allow resize &amp; retry
                    </button>
                  </div>}
                </div>
              )}
            </div>

            {result && (
              <span className={`saved-badge${result.savedPercent <= 0 ? ' saved-badge--up' : ''}`}>
                {result.savedPercent > 0 ? `−${result.savedPercent}%` : result.savedPercent < 0 ? `+${Math.abs(result.savedPercent)}%` : '0%'}
              </span>
            )}

            <span className="file-actions">
              <label className="ic-replace">Replace<input type="file" disabled={busy}
                aria-label={`Replace ${item.name}`} accept=".jpg,.jpeg,.png,.webp,.avif"
                onChange={e => { if (e.target.files[0]) onReplace(item.id, e.target.files[0]); e.target.value = ''; }} /></label>
              {result && (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onCompare(item, result)}
                    aria-label={`Compare ${item.name} before and after`}
                    title="Compare before & after"
                  >
                    <Eye />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn--accent"
                    onClick={() => onDownloadOne(result)}
                    aria-label={`Download ${result.name}`}
                    title={`Download ${result.name}`}
                  >
                    <Download />
                  </button>
                </>
              )}
              <button
                type="button"
                className="icon-btn icon-btn--danger"
                onClick={() => onRemove(item.id)}
                disabled={busy}
                aria-label={`Remove ${item.name}`}
                title="Remove"
              >
                <X />
              </button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
