const fs = require('node:fs');
const sharp = require('sharp');
const config = require('../config/env');
const { HttpError, sanitizeFilename, stripExtension } = require('./validate');

const FORMAT_MIME = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

const FORMAT_EXT = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
};

const VALID_MODES = ['high', 'balanced', 'small', 'custom'];
const VALID_FORMATS = ['original', 'jpeg', 'png', 'webp', 'avif'];

const MODE_DEFAULT_QUALITY = {
  high: 92,
  balanced: 82,
  small: 70,
  custom: 80,
};

const MODE_QUALITY_RANGE = {
  high: [90, 95],
  balanced: [80, 85],
  small: [65, 75],
  custom: [1, 100],
};

sharp.concurrency(Math.min(4, Math.max(1, Number(process.env.SHARP_CONCURRENCY) || 1)));
sharp.cache({ memory: 12, files: 0, items: 24 });

let codecPromise;
async function optimizePng(buffer) {
  if (!codecPromise) {
    codecPromise = (async () => {
      const codec = await import('@jsquash/oxipng/codec/pkg/squoosh_oxipng.js');
      const wasm = require.resolve('@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm');
      await codec.default(await fs.promises.readFile(wasm));
      return codec;
    })();
  }
  const codec = await codecPromise;
  const output = Buffer.from(codec.optimise(buffer, 2, false, false));
  if (!output.length) throw new HttpError(422, 'Oxipng produced an empty image.');
  return output.length < buffer.length ? output : buffer;
}

// Keep image and colour information while stripping private ancillary chunks.
function stripPngMetadata(buffer) {
  const chunks = [buffer.subarray(0, 8)];
  const retain = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA',
    'iCCP', 'sBIT', 'sRGB', 'cICP', 'mDCv', 'cLLi', 'bKGD', 'pHYs']);
  for (let pos = 8; pos + 12 <= buffer.length;) {
    const end = pos + 12 + buffer.readUInt32BE(pos);
    if (end > buffer.length) throw new HttpError(415, 'Incomplete PNG chunk.');
    const type = buffer.toString('ascii', pos + 4, pos + 8);
    if (retain.has(type)) chunks.push(buffer.subarray(pos, end));
    if (type === 'IEND') return Buffer.concat(chunks);
    pos = end;
  }
  throw new HttpError(415, 'Incomplete PNG image.');
}

function parseBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true' || lower === '1') return true;
    if (lower === 'false' || lower === '0') return false;
  }
  return fallback;
}

function parseHexColor(value, fallback = '#ffffff') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

/**
 * Parse and strictly clamp compression/resizing settings on the server.
 */
function parseSettings(body = {}) {
  const errors = {};
  const settings = {};

  // Compression mode
  const rawMode = String(body.mode || '').toLowerCase();
  const mode = VALID_MODES.includes(rawMode) ? rawMode : (body.quality !== undefined ? 'custom' : 'high');
  settings.mode = mode;

  // Quality (clamped per mode or 1..100 for custom)
  const [minQ, maxQ] = MODE_QUALITY_RANGE[mode];
  const rawQuality = Number(body.quality);
  if (body.quality === undefined || body.quality === null || body.quality === '') {
    settings.quality = MODE_DEFAULT_QUALITY[mode];
  } else if (!Number.isFinite(rawQuality) || rawQuality < 1 || rawQuality > 100) {
    errors.quality = 'Quality must be between 1 and 100.';
  } else {
    const rounded = Math.round(rawQuality);
    settings.quality = rawMode && mode !== 'custom'
      ? Math.min(maxQ, Math.max(minQ, rounded))
      : rounded;
  }

  // Output format
  const rawFormat = String(body.format || 'original').toLowerCase();
  const format = rawFormat === 'jpg' ? 'jpeg' : rawFormat;
  if (!VALID_FORMATS.includes(format)) {
    errors.format = 'Format must be original, jpeg, png, webp or avif.';
  } else {
    settings.format = format;
  }

  // Resize dimensions
  const ceiling = config.image.maxDimension;
  const parseDimension = (raw, key) => {
    if (raw === undefined || raw === null || raw === '' || raw === 'original') return 'original';
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      errors[key] = `${key} must be a number or "original".`;
      return 'original';
    }
    if (value < 1) {
      errors[key] = `${key} must be at least 1px.`;
      return 'original';
    }
    if (value > ceiling) {
      errors[key] = `${key} cannot be larger than ${ceiling}px.`;
      return 'original';
    }
    return Math.round(value);
  };

  settings.maxWidth = parseDimension(body.maxWidth ?? body.width, 'maxWidth');
  settings.maxHeight = parseDimension(body.maxHeight ?? body.height, 'maxHeight');
  settings.lockAspectRatio = parseBool(body.lockAspectRatio, true);
  settings.allowUpscale = false;
  settings.lossless = parseBool(body.lossless, false);
  settings.preserveMetadata = parseBool(body.preserveMetadata, false);
  settings.computeSsim = parseBool(body.computeSsim, true);
  settings.allowResizeForTarget = parseBool(body.allowResizeForTarget, false);
  settings.background = parseHexColor(body.background, '#ffffff');
  settings.filenameSuffix = typeof body.filenameSuffix === 'string'
    ? body.filenameSuffix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
    : '';

  // Optional target file size in decimal KB (1,000 B) or MB (1,000,000 B)
  settings.maxOutputBytes = null;
  settings.targetSizeInput = null;
  settings.outputSizeUnit = 'kb';
  if (body.maxOutputSize !== undefined && body.maxOutputSize !== null && body.maxOutputSize !== '') {
    const size = Number(body.maxOutputSize);
    const unit = String(body.outputSizeUnit || 'kb').toLowerCase();
    if (!Number.isFinite(size) || size <= 0) {
      errors.maxOutputSize = 'Target file size must be a positive number.';
    } else if (!['kb', 'mb'].includes(unit)) {
      errors.outputSizeUnit = 'Target file size unit must be KB or MB.';
    } else {
      const multiplier = unit === 'mb' ? 1000 * 1000 : 1000;
      const bytes = Math.round(size * multiplier);
      if (bytes < 1000) errors.maxOutputSize = 'Target file size must be at least 1 KB (1,000 bytes).';
      else if (bytes > 100 * 1000 * 1000) errors.maxOutputSize = 'Target file size cannot exceed 100 MB.';
      else {
        settings.maxOutputBytes = bytes;
        settings.targetSizeInput = size;
        settings.outputSizeUnit = unit;
      }
    }
  }

  if (Object.keys(errors).length) {
    throw new HttpError(400, Object.values(errors)[0], errors);
  }
  return settings;
}

/**
 * Compute windowed Structural Similarity Index (SSIM) between original and
 * compressed buffers at identical dimensions (capped at 512px longest edge for speed).
 */
async function computeSSIM(originalBuffer, compressedBuffer, targetWidth, targetHeight) {
  try {
    const maxEdge = 512;
    const scale = Math.min(1, maxEdge / Math.max(targetWidth, targetHeight, 1));
    const w = Math.max(8, Math.round(targetWidth * scale));
    const h = Math.max(8, Math.round(targetHeight * scale));

    const [origRaw, compRaw] = await Promise.all([
      sharp(originalBuffer, { failOn: 'error', limitInputPixels: config.image.maxPixels })
        .rotate()
        .resize(w, h, { fit: 'fill' })
        .flatten({ background: '#fff' }).toColourspace('b-w')
        .raw()
        .toBuffer(),
      sharp(compressedBuffer, { failOn: 'error', limitInputPixels: config.image.maxPixels })
        .resize(w, h, { fit: 'fill' })
        .flatten({ background: '#fff' }).toColourspace('b-w')
        .raw()
        .toBuffer(),
    ]);

    if (origRaw.length !== compRaw.length || origRaw.length < 64) return null;

    const win = 8;
    const C1 = (0.01 * 255) ** 2;
    const C2 = (0.03 * 255) ** 2;
    let totalSsim = 0;
    let windows = 0;

    for (let y = 0; y <= h - win; y += win) {
      for (let x = 0; x <= w - win; x += win) {
        let sumX = 0;
        let sumY = 0;
        const n = win * win;

        for (let wy = 0; wy < win; wy += 1) {
          const row = (y + wy) * w + x;
          for (let wx = 0; wx < win; wx += 1) {
            sumX += origRaw[row + wx];
            sumY += compRaw[row + wx];
          }
        }
        const muX = sumX / n;
        const muY = sumY / n;

        let varX = 0;
        let varY = 0;
        let covXY = 0;
        for (let wy = 0; wy < win; wy += 1) {
          const row = (y + wy) * w + x;
          for (let wx = 0; wx < win; wx += 1) {
            const dx = origRaw[row + wx] - muX;
            const dy = compRaw[row + wx] - muY;
            varX += dx * dx;
            varY += dy * dy;
            covXY += dx * dy;
          }
        }
        varX /= (n - 1);
        varY /= (n - 1);
        covXY /= (n - 1);

        const num = (2 * muX * muY + C1) * (2 * covXY + C2);
        const den = (muX * muX + muY * muY + C1) * (varX + varY + C2);
        totalSsim += den > 0 ? num / den : 1;
        windows += 1;
      }
    }

    if (!windows) return null;
    const score = Math.max(0, Math.min(1, totalSsim / windows));
    const percent = Math.round(score * 10000) / 100;
    let label = 'Aggressive compression — visible artifacts likely';
    if (score >= 0.98) label = 'High structural fidelity';
    else if (score >= 0.94) label = 'Very good visual preservation';
    else if (score >= 0.88) label = 'Balanced — minor detail softening possible';

    return { score: Number(score.toFixed(4)), percent, label };
  } catch {
    return null;
  }
}

/**
 * Inspect image metadata safely (validates pixel ceiling and dimensions).
 */
async function inspectImage(buffer, filename = 'image') {
  let metadata;
  try {
    metadata = await sharp(buffer, {
      failOn: 'error',
      limitInputPixels: config.image.maxPixels,
    }).metadata();
  } catch {
    throw new HttpError(415, `"${sanitizeFilename(filename)}" could not be decoded as an image. The file may be corrupt or exceed the ${config.image.maxMegapixels} MP limit.`);
  }

  if (!metadata.width || !metadata.height) {
    throw new HttpError(415, `"${sanitizeFilename(filename)}" has no readable image dimensions.`);
  }

  const totalPixels = metadata.width * metadata.height;
  if (totalPixels > config.image.maxPixels) {
    throw new HttpError(413, `"${sanitizeFilename(filename)}" is ${(totalPixels / 1e6).toFixed(1)} MP, exceeding the ${config.image.maxMegapixels} MP limit.`);
  }

  if (Math.max(metadata.width, metadata.height) > config.image.maxDimension) {
    throw new HttpError(413, 'Image dimensions exceed the configured limit.');
  }
  if (metadata.pages > 1 || (metadata.format === 'heif' && metadata.compression !== 'av1')) {
    throw new HttpError(415, 'Choose a single-frame JPEG, PNG, WebP or AVIF image.');
  }
  const swaps = [5, 6, 7, 8].includes(metadata.orientation);
  const orientedWidth = swaps ? metadata.height : metadata.width;
  const orientedHeight = swaps ? metadata.width : metadata.height;

  // Sharp reports 'heif' for AVIF images; normalize to 'avif' when compression is av1.
  let detected = metadata.format;
  if (detected === 'heif' && (metadata.compression === 'av1' || !metadata.compression)) {
    detected = 'avif';
  }

  return {
    format: detected,
    width: orientedWidth,
    height: orientedHeight,
    hasAlpha: Boolean(metadata.hasAlpha),
    orientation: metadata.orientation || 1,
    privateMetadata: Boolean(metadata.exif || metadata.iptc || metadata.xmp || metadata.comments?.length || metadata.tifftagPhotoshop),
    hasIcc: Boolean(metadata.icc),
  };
}

async function validateStagedImage(file) {
  const meta = await inspectImage(file.buffer, file.originalname);
  try {
    // Metadata can be readable even when the pixel stream is incomplete.
    await sharp(file.buffer, { failOn: 'warning', limitInputPixels: config.image.maxPixels })
      .resize(1, 1, { fit: 'fill' }).raw().toBuffer();
  } catch {
    throw new HttpError(415, `"${sanitizeFilename(file.originalname)}" has incomplete or unreadable image data.`);
  }
  return meta;
}

/**
 * Quality-first encoding of a single buffer.
 */
async function compressImage(file, settings) {
  const startedAt = Date.now();
  const safeOriginalName = sanitizeFilename(file.originalname, 'image');
  const meta = await inspectImage(file.buffer, safeOriginalName);
  const sourceFormat = file.detectedFormat || meta.format;
  const targetFormat = settings.format === 'original' ? sourceFormat : settings.format;

  if (!FORMAT_MIME[targetFormat]) {
    throw new HttpError(400, `Unsupported output format: ${targetFormat}.`);
  }

  const unchanged = sourceFormat === targetFormat && meta.orientation === 1
    && settings.maxWidth === 'original' && settings.maxHeight === 'original';
  const lossless = targetFormat === 'png' || (settings.lossless && ['webp', 'avif'].includes(targetFormat));
  const encodeCandidate = async (quality, targetDimensions) => {
    if (targetFormat === 'png' && unchanged && !targetDimensions) {
      const input = settings.preserveMetadata ? file.buffer : stripPngMetadata(file.buffer);
      const data = await optimizePng(input);
      return { data, info: meta };
    }
    const pipeline = sharp(file.buffer, {
      failOn: 'warning',
      limitInputPixels: config.image.maxPixels,
    }).rotate(); // Correct EXIF orientation before resizing

    if (settings.preserveMetadata) {
      pipeline.keepMetadata();
    } else if (meta.hasIcc) {
      pipeline.keepIccProfile();
    }

    // Resize handling
    const hasCustomW = settings.maxWidth !== 'original';
    const hasCustomH = settings.maxHeight !== 'original';
    const resizeOpts = {};

    if (hasCustomW) resizeOpts.width = settings.maxWidth;
    if (hasCustomH) resizeOpts.height = settings.maxHeight;

    if (targetDimensions) Object.assign(resizeOpts, targetDimensions);

    if (Object.keys(resizeOpts).length > 0) {
      const fitMode = (!settings.lockAspectRatio && hasCustomW && hasCustomH) ? 'fill' : 'inside';
      pipeline.resize({
        ...resizeOpts,
        fit: fitMode,
        kernel: sharp.kernel.lanczos3,
        withoutEnlargement: !settings.allowUpscale,
      });
    }

    // Format-specific quality-first encoders
    if (targetFormat === 'jpeg') {
      if (meta.hasAlpha) {
        pipeline.flatten({ background: settings.background });
      }
      pipeline.jpeg({
        quality,
        mozjpeg: true,
        progressive: true,
        trellisQuantisation: true,
        overshootDeringing: true,
        optimiseScans: true,
        chromaSubsampling: lossless || quality >= 90 ? '4:4:4' : '4:2:0',
      });
      return pipeline.toBuffer({ resolveWithObject: true });
    }

    if (targetFormat === 'png') {
      const out = await pipeline.png({ compressionLevel: 4, palette: false }).toBuffer({ resolveWithObject: true });
      const optimizedData = await optimizePng(out.data);
      return {
        data: optimizedData,
        info: { ...out.info, size: optimizedData.length },
      };
    }

    if (targetFormat === 'webp') {
      pipeline.webp({
        quality,
        effort: 4,
        lossless,
        alphaQuality: 100,
        smartSubsample: quality < 90,
      });
      return pipeline.toBuffer({ resolveWithObject: true });
    }

    // AVIF
    pipeline.avif({
      lossless,
      quality,
      effort: 4,
      chromaSubsampling: lossless || quality >= 90 ? '4:4:4' : '4:2:0',
    });
    return pipeline.toBuffer({ resolveWithObject: true });
  };

  const target = settings.maxOutputBytes;
  const floor = settings.mode === 'custom' ? settings.quality : MODE_QUALITY_RANGE[settings.mode][0];
  let resolved = await encodeCandidate(settings.quality);
  let qualityUsed = lossless ? null : settings.quality;
  let warning = null;
  let alreadyOptimized = false;

  const originalEligible = unchanged && (settings.preserveMetadata || !meta.privateMetadata)
    && (!lossless || targetFormat === 'png')
    && (targetFormat !== 'png' || settings.preserveMetadata || stripPngMetadata(file.buffer).equals(file.buffer));
  const originalFits = target && !lossless && originalEligible && file.size <= target;
  if (target && resolved.data.length > target && !lossless && !originalFits) {
    let low = floor;
    let high = settings.quality - 1;
    let bestFit;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const trial = await encodeCandidate(mid);
      if (trial.data.length <= target) {
        bestFit = { trial, quality: mid };
        low = mid + 1;
      } else {
        if (trial.data.length < resolved.data.length) {
          resolved = trial;
          qualityUsed = mid;
        }
        high = mid - 1;
      }
    }
    if (bestFit) {
      resolved = bestFit.trial;
      qualityUsed = bestFit.quality;
    }
  }
  if (originalFits || (originalEligible && resolved.data.length >= file.size)) {
    resolved = { data: file.buffer, info: meta };
    qualityUsed = null;
    alreadyOptimized = true;
    warning = originalFits ? 'The original already meets your target. Its encoded pixels were retained.'
      : 'The original is already as small as the optimized version. Original retained.';
  }
  if (target && settings.allowResizeForTarget && resolved.data.length > target) {
    // Start from the user's chosen output geometry, even for an unlocked resize.
    let { width, height } = resolved.info;
    for (let attempt = 0; attempt < 6 && resolved.data.length > target; attempt++) {
      if (width === 1 && height === 1) break;
      const scale = Math.min(0.9, Math.sqrt(target / resolved.data.length));
      width = Math.max(1, Math.floor(width * scale));
      height = Math.max(1, Math.floor(height * scale));
      const trial = await encodeCandidate(floor, { width, height });
      if (trial.data.length < resolved.data.length) {
        resolved = trial;
        qualityUsed = lossless ? null : floor;
        alreadyOptimized = false;
        warning = null;
      }
    }
  }
  if (target && resolved.data.length > target) {
    warning = [warning, lossless ? 'Target exceeds the savings possible with lossless compression.'
      : 'Target could not be reached within the selected quality range.'].filter(Boolean).join(' ');
  }
  const output = resolved.data;
  const outputWidth = resolved.info.width || meta.width;
  const outputHeight = resolved.info.height || meta.height;

  const baseName = stripExtension(safeOriginalName);
  const suffix = settings.filenameSuffix ? `_${settings.filenameSuffix}` : '';
  const outputName = `${baseName}${suffix}.${FORMAT_EXT[targetFormat]}`;

  const ssim = settings.computeSsim
    ? await computeSSIM(file.buffer, output, outputWidth, outputHeight)
    : null;

  const durationMs = Date.now() - startedAt;
  const savedBytes = file.size - output.length;
  const savedPercent = file.size > 0 ? Math.round((savedBytes / file.size) * 100) : 0;

  return {
    buffer: output,
    name: outputName,
    originalName: safeOriginalName,
    mime: FORMAT_MIME[targetFormat],
    originalFormat: sourceFormat,
    format: targetFormat,
    originalSize: file.size,
    compressedSize: output.length,
    savedBytes,
    savedPercent,
    originalWidth: meta.width,
    originalHeight: meta.height,
    width: outputWidth,
    height: outputHeight,
    hasAlpha: targetFormat !== 'jpeg' && meta.hasAlpha,
    mode: settings.mode,
    qualityUsed,
    alreadyOptimized,
    targetSizeMet: !settings.maxOutputBytes || output.length <= settings.maxOutputBytes,
    warning,
    ssim,
    durationMs,
  };
}

/**
 * Bounded async worker pool to keep memory bounded on Render Free.
 */
async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await fn(items[idx], idx);
    }
  });

  await Promise.all(workers);
  return results;
}

module.exports = {
  FORMAT_MIME,
  FORMAT_EXT,
  VALID_MODES,
  VALID_FORMATS,
  parseSettings,
  inspectImage,
  validateStagedImage,
  compressImage,
  computeSSIM,
  mapWithConcurrency,
};
