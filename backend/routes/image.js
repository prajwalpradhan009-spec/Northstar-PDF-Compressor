const express = require('express');
const rateLimit = require('express-rate-limit');
const jobs = require('../lib/imageJobs');
const { createReadStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const JSZip = require('jszip');
const config = require('../config/env');
const {
  imageUpload,
  validateSingleImageFile,
} = require('../middleware/upload');
const { requireAuth, requireVerified } = require('../middleware/auth');
const { attachSubscription, requireFeature } = require('../middleware/subscription');
const { checkFeatureEntitlement, recordProUsage } = require('../lib/subscriptionService');
const {
  HttpError,
  sanitizeFilename,
  stripExtension,
  contentDisposition,
} = require('../lib/validate');
const {
  FORMAT_EXT,
  parseSettings,
  mapWithConcurrency,
} = require('../lib/imageEngine');
const tempStore = require('../lib/tempStore');
const Activity = require('../models/Activity');
const { devStore } = require('../lib/devStore');
const db = require('../config/db');

const router = express.Router();

const compressLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many image processing requests. Please wait a moment and try again.' },
});

/** Allow either multipart `files[]` OR JSON `{ fileIds: [...] }` from /api/image/upload. */
function optionalImageUpload(req, res, next) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct.includes('multipart/form-data')) {
    return imageUpload(req, res, next);
  }
  return next();
}

async function recordActivity(userId, { fileCount, inputBytes, outputBytes }) {
  if (!userId || fileCount <= 0) return;
  if (!db.isConnected()) {
    if (!config.isProduction) {
      await devStore.logActivity({ userId, type: 'image-compress', fileCount, inputBytes, outputBytes });
    }
    return;
  }
  try {
    await Activity.create({ user: userId, type: 'image-compress', fileCount, inputBytes, outputBytes });
  } catch (error) {
    console.warn(`[image] could not record activity: ${error.message}`);
  }
}

/**
 * Resolve input buffers from either multipart `req.files` or staged `fileIds`,
 * returning { items, tempKeysToDelete } so callers always clean up input temp files.
 */
async function resolveInputFiles(req) {
  if (Array.isArray(req.files) && req.files.length > 0) {
    let total = 0;
    for (const f of req.files) {
      total += f.size;
      if (total > config.image.maxTotalBytes) {
        throw new HttpError(413, `Upload is too large. Keep the batch under ${Math.round(config.image.maxTotalBytes / 1024 / 1024)} MB.`);
      }
    }
    return {
      items: req.files.map((f, index) => ({ ...f, index })),
      tempKeysToDelete: [],
    };
  }

  let fileIds = req.body?.fileIds;
  if (typeof fileIds === 'string') {
    try {
      fileIds = JSON.parse(fileIds);
    } catch {
      fileIds = fileIds.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  if (!Array.isArray(fileIds) || fileIds.length === 0) {
    throw new HttpError(400, 'No image files were provided.');
  }
  if (fileIds.length > config.image.maxFiles) {
    throw new HttpError(413, `Too many files. You can process up to ${config.image.maxFiles} images at a time.`);
  }

  const items = [];
  const tempKeysToDelete = [];
  let total = 0;

  for (let i = 0; i < fileIds.length; i += 1) {
    const found = await tempStore.findByFileId(fileIds[i], req.user._id);
    if (found === 'forbidden') {
      throw new HttpError(403, 'You do not have access to one of the requested files.');
    }
    if (!found) {
      throw new HttpError(404, 'One or more uploaded files expired. Please upload again.');
    }
    total += found.buffer.length;
    if (total > config.image.maxTotalBytes) {
      throw new HttpError(413, `Upload is too large. Keep the batch under ${Math.round(config.image.maxTotalBytes / 1024 / 1024)} MB.`);
    }
    tempKeysToDelete.push(found.record.key);
    items.push({
      index: i,
      originalname: found.record.originalName,
      mimetype: found.record.mime,
      size: found.buffer.length,
      buffer: found.buffer,
    });
  }

  return { items, tempKeysToDelete };
}

async function processBatchItems(items, settings, signal) {
  let totalOutputBytes = 0;
  const outcomes = await mapWithConcurrency(items, 1, async (file) => {
    signal.throwIfAborted();
    const valid = await validateSingleImageFile(file);
    if (!valid.ok) {
      return {
        ok: false,
        index: file.index,
        originalName: sanitizeFilename(file.originalname, 'image'),
        status: valid.status,
        error: valid.error,
      };
    }

    try {
      const result = await jobs.encode(file, settings, signal);
      if (totalOutputBytes + result.buffer.length > 64 * 1024 * 1024) {
        throw new HttpError(413, 'The generated output exceeds the batch memory limit. Choose smaller dimensions or split the batch.');
      }
      totalOutputBytes += result.buffer.length;
      return { ok: true, index: file.index, result };
    } catch (err) {
      return {
        ok: false,
        index: file.index,
        originalName: sanitizeFilename(file.originalname, 'image'),
        status: err instanceof HttpError ? err.status : 422,
        error: err?.message || `Failed to process "${sanitizeFilename(file.originalname)}".`,
      };
    }
  });

  const successes = outcomes.filter((o) => o.ok);
  const failures = outcomes.filter((o) => !o.ok);

  // If every single image failed (or single-file request failed), throw the first HttpError cleanly.
  if (successes.length === 0 && failures.length > 0) {
    throw new HttpError(failures[0].status || 415, failures[0].error);
  }

  return { successes, failures };
}

function uniqueName(name, used) {
  let entry = name;
  let serial = 0;
  const base = stripExtension(name);
  while (used.has(entry.toLowerCase())) entry = base + '(' + (++serial) + ')' + name.slice(base.length);
  used.add(entry.toLowerCase());
  return entry;
}

async function buildZipBuffer(results) {
  const zip = new JSZip();
  const used = new Set();
  for (const result of results) {
    const entryName = uniqueName(result.name, used);
    zip.file(entryName, result.buffer);
  }
  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'STORE',
  });
}

/**
 * Enforce Free vs Pro image limits and Pro-only optimization flags
 * without breaking existing basic Free image compression & conversion.
 */
async function enforceImageTierRules(req, items, settings) {
  const limits = req.planLimits || { imageMaxFiles: 5 };
  const isPro = Boolean(req.subscriptionSummary?.isPro);

  if (items.length > limits.imageMaxFiles) {
    const check = await checkFeatureEntitlement(req.user._id, 'bulk_image_compression');
    if (!check.allowed) {
      const err = new HttpError(
        check.httpStatus || 403,
        `Free plan supports up to ${limits.imageMaxFiles} images per batch. Upgrade to Pro for Bulk Image Compression (up to ${check.catalog.limits.PRO.imageMaxFiles} images).`,
        { feature: 'bulk_image_compression', upgradeUrl: '/pricing' },
      );
      err.code = check.code;
      throw err;
    }
    if (items.length > check.catalog.limits.PRO.imageMaxFiles) {
      throw new HttpError(413, `Pro batches support up to ${check.catalog.limits.PRO.imageMaxFiles} images at a time.`);
    }
    await recordProUsage(req.user._id);
  }

  if (!isPro && settings.lossless) {
    const check = await checkFeatureEntitlement(req.user._id, 'advanced_image_optimization');
    if (!check.allowed) {
      const err = new HttpError(
        check.httpStatus || 403,
        'Lossless encoding and SSIM perceptual scoring are Pro features. Upgrade to unlock Advanced Image Optimization.',
        { feature: 'advanced_image_optimization', upgradeUrl: '/pricing' },
      );
      err.code = check.code;
      throw err;
    }
  }
}

/* ------------------------------------------------------------------ *
 * POST /api/image/upload — validate & stage temporary input files
 * ------------------------------------------------------------------ */
router.post('/upload', compressLimiter, requireAuth, requireVerified, jobs.admit, imageUpload, async (req, res, next) => {
  const createdKeys = [];
  try {
    if (!Array.isArray(req.files) || req.files.length === 0) {
      throw new HttpError(400, 'No image files were uploaded.');
    }

    const uploaded = [];
    const errors = [];
    let total = 0;

    for (const file of req.files) {
      total += file.size;
      if (total > config.image.maxTotalBytes) {
        throw new HttpError(413, `Upload is too large. Keep the batch under ${Math.round(config.image.maxTotalBytes / 1024 / 1024)} MB.`);
      }

      const valid = await validateSingleImageFile(file);
      if (!valid.ok) {
        errors.push({ originalName: sanitizeFilename(file.originalname, 'image'), error: valid.error, status: valid.status });
        continue;
      }

      try {
        const meta = await jobs.inspect(file, req.imageSignal);
        const safeName = sanitizeFilename(file.originalname, 'image');
        const ext = FORMAT_EXT[valid.format] || 'bin';
        const staged = await tempStore.saveBuffer({
          buffer: file.buffer,
          ownerId: req.user._id,
          kind: 'upload',
          ext,
          originalName: safeName,
          downloadName: safeName,
          mime: `image/${valid.format}`,
          ttlMs: Math.min(config.image.tempTtlMs, 30 * 60 * 1000),
        });
        createdKeys.push(staged.key);
        uploaded.push({
          fileId: staged.fileId,
          originalName: safeName,
          format: meta.format,
          mime: `image/${meta.format}`,
          size: file.size,
          width: meta.width,
          height: meta.height,
          hasAlpha: meta.hasAlpha,
        });
      } catch (err) {
        errors.push({
          originalName: sanitizeFilename(file.originalname, 'image'),
          error: err instanceof HttpError ? err.message : 'Could not stage the image.',
          status: err?.status || 415,
        });
      }
    }

    if (uploaded.length === 0 && errors.length > 0) {
      throw new HttpError(errors[0].status || 415, errors[0].error);
    }

    req.imageSignal.throwIfAborted();
    return res.status(201).json({ files: uploaded, errors });
  } catch (error) {
    await Promise.all(createdKeys.map((k) => tempStore.removeEntry(k)));
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * POST /api/image/compress — process single or batch, return metadata + base64 + downloadUrl
 * ------------------------------------------------------------------ */
router.post('/compress', compressLimiter, requireAuth, requireVerified, attachSubscription, jobs.admit, optionalImageUpload, async (req, res, next) => {
  let tempKeysToDelete = [];
  const outputKeys = [];
  try {
    const resolved = await resolveInputFiles(req);
    tempKeysToDelete = resolved.tempKeysToDelete;
    const settings = parseSettings(req.body);
    await enforceImageTierRules(req, resolved.items, settings);

    const { successes, failures } = await processBatchItems(resolved.items, settings, req.imageSignal);

    let inputBytes = 0;
    let outputBytes = 0;
    const results = [];

    for (const item of successes) {
      const r = item.result;
      inputBytes += r.originalSize;
      outputBytes += r.compressedSize;

      const savedRecord = await tempStore.saveBuffer({
        buffer: r.buffer,
        ownerId: req.user._id,
        kind: 'output',
        ext: FORMAT_EXT[r.format] || 'bin',
        originalName: r.originalName,
        downloadName: r.name,
        mime: r.mime,
      });

      outputKeys.push(savedRecord.key);
      req.imageSignal.throwIfAborted();
      results.push({
        id: savedRecord.fileId,
        index: item.index,
        name: r.name,
        originalName: r.originalName,
        mime: r.mime,
        originalFormat: r.originalFormat,
        format: r.format,
        originalSize: r.originalSize,
        compressedSize: r.compressedSize,
        savedBytes: r.savedBytes,
        savedPercent: r.savedPercent,
        originalWidth: r.originalWidth,
        originalHeight: r.originalHeight,
        width: r.width,
        height: r.height,
        hasAlpha: r.hasAlpha,
        mode: r.mode,
        qualityUsed: r.qualityUsed,
        alreadyOptimized: r.alreadyOptimized,
        targetSizeMet: r.targetSizeMet,
        warning: r.warning,
        ssim: r.ssim,
        durationMs: r.durationMs,
        downloadFilename: savedRecord.key,
        downloadUrl: `/api/image/download/${encodeURIComponent(savedRecord.key)}`,
        data: req.body.responseMode === 'download' ? undefined : r.buffer.toString('base64'),
      });
    }

    await recordActivity(req.user?._id, { fileCount: results.length, inputBytes, outputBytes });

    req.imageSignal.throwIfAborted();
    return res.json({
      settings,
      summary: {
        count: results.length,
        failedCount: failures.length,
        originalSize: inputBytes,
        compressedSize: outputBytes,
        savedBytes: inputBytes - outputBytes,
        savedPercent: inputBytes > 0 ? Math.round((1 - outputBytes / inputBytes) * 100) : 0,
      },
      results,
      errors: failures,
    });
  } catch (error) {
    tempKeysToDelete.push(...outputKeys);
    return next(error);
  } finally {
    if (tempKeysToDelete.length > 0) {
      await Promise.all(tempKeysToDelete.map((k) => tempStore.removeEntry(k)));
    }
  }
});

/* ------------------------------------------------------------------ *
 * POST /api/image/compress/batch & POST /api/image/compress-and-zip
 * Compresses batch and produces a JSZip archive.
 * ------------------------------------------------------------------ */
async function handleBatchZip(req, res, next) {
  let tempKeysToDelete = [];
  const outputKeys = [];
  try {
    if (Array.isArray(req.body?.outputs)) {
      const outputs = req.body.outputs;
      if (!outputs.length || outputs.length > config.image.maxFiles) throw new HttpError(400, 'Invalid archive size.');
      const files = [];
      const used = new Set();
      for (const output of outputs) {
        const record = await tempStore.lookup(output?.key, req.user._id);
        if (record === 'forbidden') throw new HttpError(403, 'Download access denied.');
        if (!record || record.kind !== 'output') throw new HttpError(404, 'An output has expired.');
        files.push({ path: record.diskPath, name: uniqueName(sanitizeFilename(output.name || record.downloadName), used) });
      }
      res.setHeader('Content-Disposition', contentDisposition('northstar_images.zip'));
      res.type('application/zip');
      const zip = new JSZip();
      const inputs = files.map(({ path, name }) => {
        const stream = createReadStream(path);
        zip.file(name, stream);
        return stream;
      });
      const archive = zip.generateNodeStream({ streamFiles: true, compression: 'STORE' });
      for (const input of inputs) input.once('error', error => archive.destroy(error));
      try {
        await pipeline(archive, res);
      } catch (error) {
        if (!res.destroyed) throw error;
      } finally {
        for (const input of inputs) input.destroy();
      }
      return;
    }
    const resolved = await resolveInputFiles(req);
    tempKeysToDelete = resolved.tempKeysToDelete;
    const settings = parseSettings(req.body);
    await enforceImageTierRules(req, resolved.items, settings);

    const { successes } = await processBatchItems(resolved.items, settings, req.imageSignal);
    const items = successes.map((s) => s.result);

    const inputBytes = items.reduce((sum, r) => sum + r.originalSize, 0);
    const outputBytes = items.reduce((sum, r) => sum + r.compressedSize, 0);
    const zipBuffer = await buildZipBuffer(items);

    await recordActivity(req.user?._id, { fileCount: items.length, inputBytes, outputBytes });

    if (req.query?.response === 'json') {
      const savedZip = await tempStore.saveBuffer({
        buffer: zipBuffer,
        ownerId: req.user._id,
        kind: 'zip',
        ext: 'zip',
        originalName: 'northstar_compressed_images.zip',
        downloadName: 'northstar_compressed_images.zip',
        mime: 'application/zip',
      });
      outputKeys.push(savedZip.key);
      req.imageSignal.throwIfAborted();
      return res.json({
        count: items.length,
        zipSize: zipBuffer.length,
        downloadFilename: savedZip.key,
        downloadUrl: `/api/image/download/${encodeURIComponent(savedZip.key)}`,
      });
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('Content-Disposition', contentDisposition('northstar_compressed_images.zip'));
    return res.send(zipBuffer);
  } catch (error) {
    tempKeysToDelete.push(...outputKeys);
    return next(error);
  } finally {
    if (tempKeysToDelete.length > 0) {
      await Promise.all(tempKeysToDelete.map((k) => tempStore.removeEntry(k)));
    }
  }
}

router.post('/compress/batch', compressLimiter, requireAuth, requireVerified, attachSubscription, jobs.admit, optionalImageUpload, handleBatchZip);
router.post('/compress-and-zip', compressLimiter, requireAuth, requireVerified, attachSubscription, jobs.admit, optionalImageUpload, handleBatchZip);

/* ------------------------------------------------------------------ *
 * POST /api/image/bulk-compress — Pro-only bulk compression (up to Pro limit)
 * ------------------------------------------------------------------ */
router.post('/bulk-compress', compressLimiter, requireAuth, requireVerified, requireFeature('bulk_image_compression'), jobs.admit, optionalImageUpload, handleBatchZip);

/* ------------------------------------------------------------------ *
 * POST /api/image/advanced-optimize — Pro-only lossless & SSIM optimization
 * ------------------------------------------------------------------ */
router.post('/advanced-optimize', compressLimiter, requireAuth, requireVerified, requireFeature('advanced_image_optimization'), jobs.admit, optionalImageUpload, async (req, res, next) => {
  let tempKeysToDelete = [];
  const outputKeys = [];
  try {
    const resolved = await resolveInputFiles(req);
    tempKeysToDelete = resolved.tempKeysToDelete;
    const settings = parseSettings({
      ...req.body,
      computeSsim: req.body?.computeSsim ?? true,
      lossless: req.body?.lossless ?? false,
    });

    const { successes, failures } = await processBatchItems(resolved.items, settings, req.imageSignal);
    let inputBytes = 0;
    let outputBytes = 0;
    const results = [];

    for (const item of successes) {
      const r = item.result;
      inputBytes += r.originalSize;
      outputBytes += r.compressedSize;
      const savedRecord = await tempStore.saveBuffer({
        buffer: r.buffer,
        ownerId: req.user._id,
        kind: 'output',
        ext: FORMAT_EXT[r.format] || 'bin',
        originalName: r.originalName,
        downloadName: r.name,
        mime: r.mime,
      });
      outputKeys.push(savedRecord.key);
      results.push({
        id: savedRecord.fileId,
        name: r.name,
        originalName: r.originalName,
        mime: r.mime,
        format: r.format,
        originalSize: r.originalSize,
        compressedSize: r.compressedSize,
        savedPercent: r.savedPercent,
        ssim: r.ssim,
        durationMs: r.durationMs,
        downloadFilename: savedRecord.key,
        downloadUrl: `/api/image/download/${encodeURIComponent(savedRecord.key)}`,
      });
    }

    await recordActivity(req.user?._id, { fileCount: results.length, inputBytes, outputBytes });
    return res.json({
      settings,
      summary: {
        count: results.length,
        failedCount: failures.length,
        originalSize: inputBytes,
        compressedSize: outputBytes,
        savedBytes: inputBytes - outputBytes,
        savedPercent: inputBytes > 0 ? Math.round((1 - outputBytes / inputBytes) * 100) : 0,
      },
      results,
      errors: failures,
    });
  } catch (error) {
    tempKeysToDelete.push(...outputKeys);
    return next(error);
  } finally {
    if (tempKeysToDelete.length > 0) {
      await Promise.all(tempKeysToDelete.map((k) => tempStore.removeEntry(k)));
    }
  }
});

/* ------------------------------------------------------------------ *
 * POST /api/image/convert — dedicated format conversion endpoint
 * ------------------------------------------------------------------ */
router.post('/convert', compressLimiter, requireAuth, requireVerified, jobs.admit, optionalImageUpload, async (req, res, next) => {
  let tempKeysToDelete = [];
  const outputKeys = [];
  try {
    const targetFormat = String(req.body?.format || '').toLowerCase();
    if (!targetFormat || targetFormat === 'original') {
      throw new HttpError(400, 'Specify a target format: jpeg, png, webp, or avif.', {
        format: 'Choose a target format.',
      });
    }

    const resolved = await resolveInputFiles(req);
    tempKeysToDelete = resolved.tempKeysToDelete;
    const settings = parseSettings({ ...req.body, mode: req.body?.mode || 'high' });

    const { successes, failures } = await processBatchItems(resolved.items, settings, req.imageSignal);
    let inputBytes = 0;
    let outputBytes = 0;
    const results = [];

    for (const item of successes) {
      const r = item.result;
      inputBytes += r.originalSize;
      outputBytes += r.compressedSize;
      const savedRecord = await tempStore.saveBuffer({
        buffer: r.buffer,
        ownerId: req.user._id,
        kind: 'output',
        ext: FORMAT_EXT[r.format] || 'bin',
        originalName: r.originalName,
        downloadName: r.name,
        mime: r.mime,
      });

      outputKeys.push(savedRecord.key);
      req.imageSignal.throwIfAborted();
      results.push({
        id: savedRecord.fileId,
        name: r.name,
        originalName: r.originalName,
        mime: r.mime,
        originalFormat: r.originalFormat,
        format: r.format,
        originalSize: r.originalSize,
        compressedSize: r.compressedSize,
        width: r.width,
        height: r.height,
        ssim: r.ssim,
        durationMs: r.durationMs,
        downloadFilename: savedRecord.key,
        downloadUrl: `/api/image/download/${encodeURIComponent(savedRecord.key)}`,
        data: req.body.responseMode === 'download' ? undefined : r.buffer.toString('base64'),
      });
    }

    await recordActivity(req.user?._id, { fileCount: results.length, inputBytes, outputBytes });
    req.imageSignal.throwIfAborted();
    return res.json({ results, errors: failures });
  } catch (error) {
    tempKeysToDelete.push(...outputKeys);
    return next(error);
  } finally {
    if (tempKeysToDelete.length > 0) {
      await Promise.all(tempKeysToDelete.map((k) => tempStore.removeEntry(k)));
    }
  }
});

/* ------------------------------------------------------------------ *
 * GET /api/image/download/:filename — authorized temporary download
 * ------------------------------------------------------------------ */
router.get('/download/:filename', requireAuth, requireVerified, async (req, res, next) => {
  try {
    const found = await tempStore.lookup(req.params.filename, req.user._id);
    if (found === 'forbidden') {
      throw new HttpError(403, 'You do not have permission to download this file.');
    }
    if (!found) {
      throw new HttpError(404, 'This temporary download has expired or was cleaned up. Run the job again to generate a fresh file.');
    }

    const record = found;
    res.setHeader('Content-Type', record.mime);
    res.setHeader('Content-Length', String(record.size));
    res.setHeader('Content-Disposition', contentDisposition(record.downloadName));
    res.setHeader('Cache-Control', 'no-store');
    return res.sendFile(record.diskPath);
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * DELETE /api/image/cleanup — explicit temporary storage cleanup
 * ------------------------------------------------------------------ */
router.delete('/cleanup', requireAuth, requireVerified, async (req, res, next) => {
  try {
    const keys = Array.isArray(req.body?.keys) ? req.body.keys : null;
    const removed = await tempStore.cleanupOwner(req.user._id, { keys });
    return res.json({ cleaned: removed });
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * GET /api/image/limits — lets the client validate before uploading
 * ------------------------------------------------------------------ */
router.get('/limits', (req, res) => {
  res.json({
    maxFiles: config.image.maxFiles,
    maxUploadMb: config.image.maxUploadMb,
    maxMegapixels: config.image.maxMegapixels,
    maxDimension: config.image.maxDimension,
    accepted: ['jpg', 'jpeg', 'png', 'webp', 'avif'],
    outputFormats: ['original', 'jpeg', 'png', 'webp', 'avif'],
  });
});

module.exports = router;
