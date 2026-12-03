import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import AuthGateModal from '../components/AuthGateModal';
import Dropzone from '../components/Dropzone';
import Reveal from '../components/Reveal';
import { Loader } from '../components/Loader';
import CompressionSettings from '../components/image/CompressionSettings';
const ImageCompareModal = lazy(() => import('../components/image/ImageCompareModal'));
import ImageResultList from '../components/image/ImageResultList';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { images as imagesApi } from '../lib/api';
import { loadToolSettings, saveToolSettings } from '../lib/pendingSettings';
import {
  downloadBlob, exactBytes, formatBytes, uid,
} from '../lib/format';
import {
  Archive, CheckCircle2, Download, Eye, ShieldCheck,
  Trash, Upload, X, Zap,
} from '../components/icons';

const ACCEPTED_MIME = [
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
  'image/x-webp',
  'image/avif',
];
const ACCEPTED_EXT = ['jpg', 'jpeg', 'png', 'webp', 'avif'];

const DEFAULT_LIMITS = {
  maxFiles: Number(import.meta.env.VITE_IMAGE_MAX_FILES) || 10,
  maxUploadMb: Number(import.meta.env.VITE_IMAGE_MAX_UPLOAD_MB) || 20,
  maxDimension: 8000,
  maxMegapixels: 40,
};

const DEFAULT_SETTINGS = {
  mode: 'high',
  quality: 92,
  format: 'original',
  preserveDimensions: true,
  maxWidth: 'original',
  maxHeight: 'original',
  lockAspectRatio: true,
  maxOutputSize: '',
  outputSizeUnit: 'kb',
  allowResizeForTarget: false,
  preserveMetadata: false,
  lossless: false,
  computeSsim: false,
  background: '#ffffff',
  filenameSuffix: '',
};

function SavingsPercent({ value }) {
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    let frame;
    const tick = now => {
      const fraction = Math.min(1, (now - start) / 550);
      setDisplay(Math.round(value * fraction));
      if (fraction < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <><span aria-hidden="true">{display}%</span><span className="sr-only">{value}%</span></>;
}

function isAcceptedImage(file) {
  const type = (file.type || '').toLowerCase();
  const ext = ((file.name || '').split('.').pop() || '').toLowerCase();
  return ACCEPTED_MIME.includes(type) || ACCEPTED_EXT.includes(ext);
}

function batchResult(results, errors) {
  if (!results.length && !errors.length) return null;
  const originalSize = results.reduce((sum, row) => sum + row.originalSize, 0);
  const compressedSize = results.reduce((sum, row) => sum + row.compressedSize, 0);
  return {
    results, errors,
    summary: { count: results.length, originalSize, compressedSize,
      savedPercent: originalSize ? Math.round(100 * (1 - compressedSize / originalSize)) : 0 },
  };
}

function withoutImage(batch, id) {
  return batch && batchResult(batch.results.filter(row => row.sourceId !== id),
    batch.errors.filter(row => row.sourceId !== id));
}

export default function ImageCompressor({ resize = false }) {
  const [params] = useSearchParams();
  const target = /^(20|50|100|200|500)(kb)$|^([125])(mb)$/.exec(params.get('target') || '');
  const requestedFormat = params.get('format');
  const saved = useMemo(() => loadToolSettings('image'), []);
  const initialSettings = useMemo(() => {
    const base = { ...DEFAULT_SETTINGS, ...saved?.settings };
    if (['jpeg', 'png', 'webp', 'avif'].includes(requestedFormat)) base.format = requestedFormat;
    if (resize && target) {
      return { ...base, maxOutputSize: target[1] || target[3], outputSizeUnit: target[2] || target[4] };
    }
    if (resize && !base.maxOutputSize) {
      return { ...base, maxOutputSize: '100', outputSizeUnit: 'kb' };
    }
    return base;
  }, [resize, saved, target, requestedFormat]);

  const { isAuthenticated, isVerified, refreshUser } = useAuth();
  const { success, error, info } = useToast();

  const [limits, setLimits] = useState(DEFAULT_LIMITS);
  const [images, setImages] = useState([]);
  const [settings, setSettings] = useState(initialSettings);
  const [dropState, setDropState] = useState('normal');
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [results, setResults] = useState(null);
  const [compareItem, setCompareItem] = useState(null);
  const [gateOpen, setGateOpen] = useState(false);

  const abortRef = useRef(null);
  const previews = useRef(new Map());
  const outputKeys = useRef(new Set());
  const pendingActionRef = useRef(null);
  const timer = useRef(null);

  useEffect(() => {
    document.title = resize ? 'Image Resizer — NorthStar' : 'Image Compressor — NorthStar';
  }, [resize]);

  useEffect(() => {
    const controller = new AbortController();
    imagesApi.limits(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted && data?.maxFiles) {
          setLimits({
            maxFiles: data.maxFiles,
            maxUploadMb: data.maxUploadMb,
            maxDimension: data.maxDimension || 8000,
            maxMegapixels: data.maxMegapixels || 40,
          });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    saveToolSettings('image', { settings });
  }, [settings]);

  useEffect(() => {
    const current = new Set(results?.results.map(row => row.downloadFilename));
    const discarded = [...outputKeys.current].filter(key => !current.has(key));
    outputKeys.current = current;
    if (discarded.length) imagesApi.cleanup(discarded).catch(() => {});
  }, [results]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      clearTimeout(timer.current);
      previews.current.forEach((url) => URL.revokeObjectURL(url));
      previews.current.clear();
      if (outputKeys.current.size) imagesApi.cleanup([...outputKeys.current]).catch(() => {});
      outputKeys.current.clear();
    },
    [],
  );

  const patchSettings = useCallback((patch) => {
    setSettings((current) => ({ ...current, ...patch }));
    setResults(null);
  }, []);

  const addImages = useCallback(
    (incoming, replaceId = null) => {
      const accepted = [];
      const issues = [];

      const slots = replaceId ? 1 : limits.maxFiles - images.length;
      for (const file of incoming) {
        if (!isAcceptedImage(file)) {
          issues.push(`${file.name} has an unsupported format.`);
          continue;
        }
        if (file.size > limits.maxUploadMb * 1024 * 1024) {
          issues.push(`${file.name} exceeds the ${limits.maxUploadMb} MB limit.`);
          continue;
        }
        if (accepted.length >= slots) { error("Image queue is full."); break; }
        const id = uid();
        previews.current.set(id, URL.createObjectURL(file));
        accepted.push({
          id,
          file,
          name: file.name,
          size: file.size,
          width: null,
          height: null,
        });
      }

      if (issues.length) error(issues.join(' '));

      if (!accepted.length) {
        setDropState('error');
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setDropState('normal'), 900);
        return;
      }

      if (replaceId) {
        URL.revokeObjectURL(previews.current.get(replaceId));
        previews.current.delete(replaceId);
      }
      setImages((current) => replaceId
        ? current.map((item) => item.id === replaceId ? accepted[0] : item)
        : [...current, ...accepted]);

      setDropState('success');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDropState('normal'), 1100);
      if (replaceId) setResults(current => withoutImage(current, replaceId));

      accepted.forEach((item) => {
        const probe = new Image();
        probe.onload = () => {
          setImages((current) =>
            current.map((row) => (row.id === item.id ? { ...row, width: probe.naturalWidth, height: probe.naturalHeight } : row)),
          );
        };
        probe.src = previews.current.get(item.id);
      });
    },
    [error, limits.maxFiles, limits.maxUploadMb, images.length],
  );

  const removeImage = useCallback((id) => {
    const url = previews.current.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      previews.current.delete(id);
    }
    setImages((current) => current.filter((item) => item.id !== id));
    setResults(current => withoutImage(current, id));
  }, []);

  const clearAll = useCallback(() => {
    previews.current.forEach((url) => URL.revokeObjectURL(url));
    previews.current.clear();
    setImages([]);
    setResults(null);
    setCompareItem(null);
  }, []);

  const buildForm = useCallback((item, override = null) => {
    const s = override ? { ...settings, ...override } : settings;
    const form = new FormData();
    form.append('files', item.file);
    form.append('responseMode', 'download');
    form.append('lossless', String(s.lossless));
    form.append('mode', s.mode);
    form.append('quality', String(s.quality));
    form.append('format', s.format);
    form.append('maxWidth', s.preserveDimensions ? 'original' : String(s.maxWidth));
    form.append('maxHeight', s.preserveDimensions ? 'original' : String(s.maxHeight));
    form.append('lockAspectRatio', String(s.lockAspectRatio));
    form.append('maxOutputSize', s.maxOutputSize || '');
    form.append('outputSizeUnit', s.outputSizeUnit);
    form.append('allowResizeForTarget', String(s.allowResizeForTarget));
    form.append('preserveMetadata', String(s.preserveMetadata));
    form.append('computeSsim', String(s.computeSsim));
    form.append('background', s.background || '#ffffff');
    if (s.filenameSuffix) form.append('filenameSuffix', s.filenameSuffix);
    return form;
  }, [settings]);

  const runCompress = useCallback(async (overrideSettings = null, retryOnly = false, sourceId = null) => {
    if (busy || abortRef.current) return;
    if (!images.length) {
      error('Add at least one image to process.');
      return;
    }
    if (!isAuthenticated || !isVerified) {
      pendingActionRef.current = 'compress';
      setGateOpen(true);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusy(true);
    const previous = results?.results || [];
    const queue = images.filter(item => {
      if (sourceId) return item.id === sourceId;
      if (retryOnly) return results?.errors.some(row => row.sourceId === item.id);
      return !previous.some(row => row.sourceId === item.id) || results?.errors.some(row => row.sourceId === item.id);
    });
    const completed = [...previous];
    const pendingIds = new Set(queue.map(item => item.id));
    const failures = (results?.errors || []).filter(row => !pendingIds.has(row.sourceId));
    const publish = () => {
      setResults(batchResult([...completed], [...failures]));
    };
    publish();
    try {
      for (const [index, item] of queue.entries()) {
        controller.signal.throwIfAborted();
        const progress = (percent) => setProgressText(
          percent === 100 ? `Encoding ${item.name} (${index + 1}/${queue.length})…`
            : `Uploading ${item.name} · ${percent}% (${index + 1}/${queue.length})`
        );
        progress(0);
        try {
          const data = await imagesApi.compressWithProgress(buildForm(item, overrideSettings), controller.signal, progress);
          const row = { ...data.results[0], sourceId: item.id };
          const prior = completed.findIndex(entry => entry.sourceId === item.id);
          if (prior === -1) completed.push(row);
          else completed[prior] = row;
        } catch (err) {
          if (controller.signal.aborted || [401, 403].includes(err.status)) throw err;
          failures.push({ sourceId: item.id, error: err.message });
        }
        publish();
      }
      if (failures.length) info(`${failures.length} image(s) need attention.`);
      else success('Your images are ready.');
    } catch (err) {
      if (err?.name === 'AbortError') {
        info('Compression cancelled.');
        return;
      }
      if (err?.status === 401 || err?.status === 403) {
        await refreshUser().catch(() => {});
        pendingActionRef.current = 'compress';
        setGateOpen(true);
      }
      error(err.message || 'Compression failed. Please try again.');
    } finally {
      setBusy(false);
      setProgressText('');
      abortRef.current = null;
    }
  }, [images, results, busy, isAuthenticated, isVerified, refreshUser, error, success, info, buildForm]);

  const cancelProcessing = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const downloadOne = useCallback(
    async (result) => {
      if (!result) return;
      try {
        downloadBlob(await imagesApi.download(result.downloadFilename), result.name);
        success(`Download started for ${result.name}`);
      } catch (err) { error(err.message); }
    },
    [success, error],
  );

  const downloadAll = useCallback(async () => {
    if (busy || abortRef.current) return;
    if (images.length < 2 && results?.results?.[0]) {
      downloadOne(results.results[0]);
      return;
    }
    if (!isAuthenticated || !isVerified) {
      pendingActionRef.current = 'zip';
      setGateOpen(true);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setProgressText('Building ZIP archive…');
    try {
      const { blob, name } = await imagesApi.compressAndZip({ outputs: results.results.map(row => ({ key: row.downloadFilename, name: row.name })) }, controller.signal);
      downloadBlob(blob, name);
      success(`Download started for ${name} (${formatBytes(blob.size)})`);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (err?.status === 401 || err?.status === 403) {
        await refreshUser().catch(() => {});
        pendingActionRef.current = 'zip';
        setGateOpen(true);
      }
      error(err.message || 'Could not build the ZIP archive.');
    } finally {
      setBusy(false);
      setProgressText('');
      abortRef.current = null;
    }
  }, [busy, images.length, results, isAuthenticated, isVerified, refreshUser, buildForm, downloadOne, success, error]);

  useEffect(() => {
    if (!isAuthenticated || !isVerified || !pendingActionRef.current || gateOpen) return;
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    if (action === 'zip') downloadAll();
    else runCompress();
  }, [isAuthenticated, isVerified, gateOpen, downloadAll, runCompress]);

  const totalSize = useMemo(() => images.reduce((sum, item) => sum + item.size, 0), [images]);
  const primaryAspectRatio = useMemo(() => {
    const first = images.find((img) => img.width && img.height);
    return first ? first.width / first.height : null;
  }, [images]);

  const resultFor = useCallback(
    (id) => results?.results?.find((row) => row.sourceId === id) || null,
    [results],
  );
  const errorFor = useCallback(
    (id) => results?.errors?.find((row) => row.sourceId === id) || null,
    [results],
  );

  return (
    <div className="page page--top studio-workspace ic-page">
      <header className="ic-hero" data-surface={resize ? 'lime' : 'ice'}>
        <div className="ic-intro">
          <p className="ic-eyebrow"><span />NorthStar / Image {resize ? 'resizer' : 'compressor'}</p>
          <h1><span><b>{resize ? 'ANY SIZE.' : 'LESS SIZE.'}</b></span><span><b>{resize ? 'EVERY PIXEL.' : 'MORE CLARITY.'}</b></span></h1>
          <p>{resize ? 'Choose pixel dimensions, preserve proportions and compare your output before downloading.' : 'Choose a target size, compare fine detail and download the result in your preferred format.'}</p>
          <div className="ic-hero-actions"><a href="#image-workspace">Open workspace <Upload size={17}/></a><a href="#image-engine">Explore the engine ↓</a></div>
        </div>
        <figure className="ic-plate" onPointerMove={event => {
          if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
          const box = event.currentTarget.getBoundingClientRect();
          event.currentTarget.style.setProperty('--offset', ((event.clientX - box.left) / box.width - 0.5) * 10 + 'px');
        }} onPointerLeave={event => event.currentTarget.style.setProperty('--offset','0px')}>
          <div className="ic-film"><div className="ic-landscape" role="img" aria-label="Alpine landscape with a detail inspection frame"><i /></div>
          <figcaption><span>Alpine field</span><span>Detail study</span></figcaption></div>
        </figure>
      </header>
      <div className="ic-engines"><span>Processing engines</span><b>Sharp</b><b>MozJPEG</b><b>Oxipng</b></div>
      <section id="image-workspace" className="ic-workspace glass-panel">
        <p className="ic-eyebrow"><span />Workspace</p>
        <h2>{resize ? 'Resize your images' : 'Optimize your images'}<span>.</span></h2>
        <Dropzone
          onFiles={addImages}
          accept=".jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif"
          multiple
          state={dropState}
          icon={<Upload />}
          title="Drop your images here"
          text="Drag and drop, or select files from your device."
          hint={`JPG, PNG, WEBP, AVIF · up to ${limits.maxFiles} images · ${limits.maxUploadMb} MB & ${limits.maxMegapixels} MP max`}
          disabled={busy}
          buttonLabel={images.length ? "Add more images" : "Browse images"}
          titleId="img-drop-title"
          describedBy="img-drop-hint"
        />
        <p id="img-drop-hint" className="sr-only">
          Accepts JPG, JPEG, PNG, WEBP and AVIF images, up to {limits.maxFiles} images with a maximum size of {limits.maxUploadMb} megabytes each.
        </p>

        {(
          <CompressionSettings
            sourceFormats={images.map(item => item.file.type.split("/")[1] || item.name.split(".").pop().toLowerCase())}
            resize={resize}
            settings={settings}
            onPatch={patchSettings}
            onReset={() => {
              setSettings(DEFAULT_SETTINGS);
              setResults(null);
            }}
            busy={busy}
            maxDimension={limits.maxDimension}
            primaryAspectRatio={primaryAspectRatio}
          />
        )}

        {images.length > 0 && (
          <>
            <div className="row-between mt-26 mb-14">
              <p className="text-soft text-sm" role="status">
                <strong style={{ color: 'var(--text)' }}>{images.length}</strong> image
                {images.length === 1 ? '' : 's'} · {formatBytes(totalSize)} ({exactBytes(totalSize)})
              </p>
              <button
                type="button"
                className="icon-btn icon-btn--danger"
                onClick={clearAll}
                disabled={busy}
                aria-label="Remove all images"
                title="Remove all"
              >
                <Trash />
              </button>
            </div>

            <ImageResultList
              images={images}
              previewsMap={previews.current}
              resultFor={resultFor}
              errorFor={errorFor}
              busy={busy}
              onCompare={(item, result) => setCompareItem({ item, result })}
              onDownloadOne={downloadOne}
              onRemove={removeImage}
              onReplace={(id, file) => addImages([file], id)}
              onRename={(id, name) => setResults(current => ({ ...current, results: current.results.map(row =>
                row.sourceId === id ? { ...row, name } : row) }))}
              onRetryWithOption={(id, override) => runCompress(override, false, id)}
            />

            {results?.errors?.length > 0 && <button className="glass-button" disabled={busy} onClick={() => runCompress(null, true)}>Retry failed images</button>}
            {busy && (
              <div className="progress mt-20" role="status" aria-live="polite">
                <div className="progress-head">
                  <span className="row" style={{ gap: 9 }}>
                    <span className="spinner" aria-hidden="true" />
                    <span>{progressText || 'Processing images…'}</span>
                  </span>
                  <button
                    type="button"
                    className="glass-button glass-button--ghost glass-button--sm"
                    onClick={cancelProcessing}
                  >
                    <X size={14} /> Cancel
                  </button>
                </div>
                <div className="progress-track">
                  <div className="progress-fill progress-fill--indeterminate" />
                </div>
              </div>
            )}

            <div className="action-row mt-26" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="glass-button glass-button--lg" onClick={() => runCompress()}
                disabled={busy || (results?.results.length === images.length && !results?.errors.length)}>
                {busy ? <Loader text="Processing…" /> : <><Zap /> {resize ? 'Resize & Compress' : 'Compress Images'}</>}
              </button>
              <button
                type="button"
                className="glass-button glass-button--ghost glass-button--lg"
                onClick={downloadAll}
                disabled={busy || !results?.results?.length}
              >
                <Archive /> {images.length > 1 ? 'Download All (ZIP)' : 'Download Image'}
              </button>
            </div>
          </>
        )}

        {!busy && results && results.results?.length > 0 && (
          <div className="glass-panel result-hero mt-32" role="status">
            <div className="result-icon" aria-hidden="true">
              <CheckCircle2 />
            </div>
            <h2 className="result-title">{results.results.length === images.length && !results.errors.length
              ? 'Compression Complete' : 'Available downloads'}</h2>
            <p className="result-sub">
              {results.summary.count} image{results.summary.count === 1 ? '' : 's'} processed
              {' · ' + [...new Set(results.results.map(row => row.format.toUpperCase()))].join(', ')}
            </p>

            <div className="metrics">
              <div className="metric">
                <span className="metric-label">Original</span>
                <span className="metric-value">{formatBytes(results.summary.originalSize)}</span>
                <span className="metric-note">{exactBytes(results.summary.originalSize)}</span>
              </div>
              <div className="metric">
                <span className="metric-label">Compressed</span>
                <span className="metric-value">{formatBytes(results.summary.compressedSize)}</span>
                <span className="metric-note">{exactBytes(results.summary.compressedSize)}</span>
              </div>
              <div className="metric">
                <span className="metric-label">Saved</span>
                <span
                  className={`metric-value ${results.summary.savedPercent > 0 ? 'metric-value--good' : 'metric-value--warn'}`}
                >
                  <SavingsPercent value={results.summary.savedPercent} />
                </span>
                <span className="metric-note">
                  {formatBytes(Math.abs(results.summary.originalSize - results.summary.compressedSize))} {results.summary.originalSize >= results.summary.compressedSize ? "saved" : "larger"}
                </span>
              </div>
            </div>

            <div className="action-row">
              {results.results[0] && (
                <button
                  type="button"
                  className="glass-button glass-button--ghost"
                  onClick={() => {
                    const firstResult = results.results[0];
                    const firstSource = images.find((img) => img.id === firstResult.sourceId) || images[0];
                    setCompareItem({ item: firstSource, result: firstResult });
                  }}
                >
                  <Eye /> Compare Before &amp; After
                </button>
              )}
              {results.results.length === 1 ? (
                <button type="button" className="glass-button" onClick={() => downloadOne(results.results[0])}>
                  <Download /> Download Image
                </button>
              ) : (
                <button type="button" className="glass-button" onClick={downloadAll} disabled={busy}>
                  <Archive /> Download ZIP
                </button>
              )}
              <button type="button" className="glass-button glass-button--ghost" onClick={clearAll}>
                <Upload /> Compress more images
              </button>
            </div>
          </div>
        )}

        <p className="text-dim text-sm mt-26 row" style={{ gap: 8 }}>
          <ShieldCheck style={{ width: 15, height: 15, color: 'var(--cyan)', flexShrink: 0 }} />
          {isAuthenticated && isVerified
            ? 'Files are verified by magic bytes, processed with Sharp + MozJPEG + Oxipng, and temporary outputs expire automatically.'
            : 'Configure settings and preview locally. Sign in with a verified email when ready to process.'}
        </p>
      </section>
      <section id="image-engine" className="ic-notes">
        <Reveal><p className="ic-eyebrow"><span />Technology</p><h2>Inside the engine.</h2>
        <p>Sharp reads the original for every encoding attempt. MozJPEG protects fine detail at high quality, and Oxipng optimizes PNG files losslessly.</p></Reveal>
        <Reveal className="ic-privacy"><p className="ic-eyebrow"><ShieldCheck size={16}/>Privacy</p><h2>Private by design.</h2>
        <p>Your verified account controls access to temporary downloads. Uploaded files expire automatically. Metadata is stripped by default.</p></Reveal>
      </section>
      <Reveal className="ic-end"><h2>Ready to compress?</h2><a href="#image-workspace">Open workspace ↑</a></Reveal>
      {compareItem && <Suspense fallback={<p role="status">Opening comparison…</p>}><ImageCompareModal
        open={Boolean(compareItem)}
        onClose={() => setCompareItem(null)}
        sourceItem={compareItem?.item}
        result={compareItem?.result}
        originalUrl={compareItem?.item ? previews.current.get(compareItem.item.id) : null}
        onDownload={downloadOne}
      /></Suspense>}

      <AuthGateModal
        open={gateOpen}
        onClose={() => setGateOpen(false)}
        toolName={resize ? 'the Image Resizer' : 'the Image Compressor'}

      />
    </div>
  );
}
