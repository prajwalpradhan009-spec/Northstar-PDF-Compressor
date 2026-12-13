const express = require('express');
const rateLimit = require('express-rate-limit');
const JSZip = require('jszip');
const { PDFDocument, degrees } = require('pdf-lib');
const config = require('../config/env');
const { pdfUpload, assertFilesAreGenuine } = require('../middleware/upload');
const { requireAuth, requireVerified } = require('../middleware/auth');
const { requireFeature } = require('../middleware/subscription');
const { HttpError, sanitizeFilename, stripExtension, contentDisposition } = require('../lib/validate');
const Activity = require('../models/Activity');
const { devStore } = require('../lib/devStore');
const db = require('../config/db');

const router = express.Router();

const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many merge requests. Please wait a moment and try again.' },
});

/** Pull `order` from the request so the client can reorder before merging. */
function requestedOrder(req, count) {
  const raw = req.body?.order;
  if (!raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== count) return null;
  // Every index exactly once, otherwise fall back to upload order.
  const indexes = parsed.map(Number);
  const sorted = [...indexes].sort((a, b) => a - b);
  const isPermutation = sorted.every((value, position) => value === position);
  return isPermutation ? indexes : null;
}

function safeOutputName(files) {
  if (files.length === 1) {
    return `${stripExtension(sanitizeFilename(files[0].originalname, 'document'))}_merged.pdf`;
  }
  return 'northstar_merged.pdf';
}

async function recordActivity(userId, { type = 'pdf-merge', fileCount, inputBytes, outputBytes }) {
  // Stats must never fail a user's merge — the download already succeeded.
  if (!userId) return;
  if (!db.isConnected()) {
    if (!config.isProduction) {
      await devStore.logActivity({ userId, type, fileCount, inputBytes, outputBytes });
    }
    return;
  }
  try {
    await Activity.create({
      user: userId,
      type,
      fileCount,
      inputBytes,
      outputBytes,
    });
  } catch (error) {
    console.warn(`[pdf] could not record activity: ${error.message}`);
  }
}

/* ------------------------------------------------------------------ *
 * POST /api/pdf/merge
 * Multipart field: files[]  (1..PDF_MAX_FILES)
 * Optional field:    order  (JSON array of indices, for reordering)
 * ------------------------------------------------------------------ */
router.post('/merge', uploadLimiter, requireAuth, requireVerified, pdfUpload, async (req, res, next) => {
  try {
    await assertFilesAreGenuine(req.files, { label: 'pdf', maxTotalBytes: config.pdf.maxTotalBytes });

    const order = requestedOrder(req, req.files.length);
    const ordered = order ? order.map((index) => req.files[index]) : req.files;

    const merged = await PDFDocument.create();
    let totalPages = 0;
    const sources = [];

    for (const file of ordered) {
      let source;
      try {
        source = await PDFDocument.load(file.buffer, {
          // Ignore the embedded page tree so a damaged xref does not fail the
          // whole batch; updateMetadata keeps merged output tidy.
          ignoreEncryption: false,
          updateMetadata: false,
        });
      } catch (error) {
        throw new HttpError(415, `"${sanitizeFilename(file.originalname)}" is not a readable PDF. The file may be corrupt or password-protected.`);
      }
      if (source.getPageCount() === 0) {
        throw new HttpError(415, `"${sanitizeFilename(file.originalname)}" has no pages.`);
      }
      totalPages += source.getPageCount();
      if (totalPages > config.pdf.maxPages) {
        throw new HttpError(413, `Merged documents would exceed ${config.pdf.maxPages} pages. Merge fewer or smaller files.`);
      }
      sources.push(source);
    }

    for (const source of sources) {
      const pages = await merged.copyPages(source, source.getPageIndices());
      pages.forEach((page) => merged.addPage(page));
    }

    merged.setProducer('NorthStar PDF Merger');
    merged.setCreator('NorthStar');
    merged.setCreationDate(new Date());

    const bytes = await merged.save({ useObjectStreams: true });

    const filename = safeOutputName(ordered);
    await recordActivity(req.user?._id, {
      fileCount: ordered.length,
      inputBytes: ordered.reduce((sum, file) => sum + file.size, 0),
      outputBytes: bytes.length,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Content-Disposition', contentDisposition(filename));
    res.setHeader('X-Page-Count', String(totalPages));
    res.setHeader('X-Source-Count', String(ordered.length));
    return res.send(Buffer.from(bytes));
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * POST /api/pdf/inspect — page counts for the upload cards
 * ------------------------------------------------------------------ */
router.post('/inspect', uploadLimiter, requireAuth, requireVerified, pdfUpload, async (req, res, next) => {
  try {
    await assertFilesAreGenuine(req.files, { label: 'pdf', maxTotalBytes: config.pdf.maxTotalBytes });

    const results = [];
    for (const file of req.files) {
      let pageCount = null;
      try {
        const doc = await PDFDocument.load(file.buffer, { ignoreEncryption: true, updateMetadata: false });
        pageCount = doc.getPageCount();
      } catch {
        // A file that cannot be parsed still merges-fails later; report 0 here
        // rather than rejecting the whole drop.
        pageCount = 0;
      }
      results.push({
        name: sanitizeFilename(file.originalname, 'document.pdf'),
        size: file.size,
        pageCount,
      });
    }

    res.json({ files: results });
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * Helpers for Pro PDF tools
 * ------------------------------------------------------------------ */

function parsePageSelection(spec, totalPages) {
  if (!spec || String(spec).trim().toLowerCase() === 'all') {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set();
  const parts = String(spec).split(',').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end > totalPages || start > end) {
        throw new HttpError(400, `Invalid page range "${part}". Document has ${totalPages} pages.`);
      }
      for (let p = start; p <= end; p += 1) pages.add(p);
    } else if (/^\d+$/.test(part)) {
      const p = Number(part);
      if (p < 1 || p > totalPages) {
        throw new HttpError(400, `Page ${p} is out of range (1–${totalPages}).`);
      }
      pages.add(p);
    } else {
      throw new HttpError(400, `Invalid page selection "${part}". Use numbers or ranges like 1-3,5.`);
    }
  }
  if (!pages.size) throw new HttpError(400, 'Select at least one page.');
  return [...pages];
}

async function loadSinglePdf(req) {
  if (!Array.isArray(req.files) || req.files.length !== 1) {
    throw new HttpError(400, 'Upload exactly one PDF file for this tool.');
  }
  await assertFilesAreGenuine(req.files, { label: 'pdf', maxTotalBytes: config.pdf.maxTotalBytes });
  const file = req.files[0];
  let doc;
  try {
    doc = await PDFDocument.load(file.buffer, { ignoreEncryption: false, updateMetadata: false });
  } catch {
    throw new HttpError(415, `"${sanitizeFilename(file.originalname)}" is not a readable PDF or is password-protected.`);
  }
  if (doc.getPageCount() === 0) {
    throw new HttpError(415, `"${sanitizeFilename(file.originalname)}" has no pages.`);
  }
  return { file, doc };
}

/* ------------------------------------------------------------------ *
 * POST /api/pdf/compress — Pro: structural PDF optimization
 * ------------------------------------------------------------------ */
router.post('/compress', uploadLimiter, requireAuth, requireVerified, requireFeature('pdf_compress_pro'), pdfUpload, async (req, res, next) => {
  try {
    const { file, doc } = await loadSinglePdf(req);
    const stripMeta = String(req.body?.stripMetadata ?? 'true') !== 'false';
    if (stripMeta) {
      doc.setTitle('');
      doc.setAuthor('');
      doc.setSubject('');
      doc.setKeywords([]);
      doc.setProducer('NorthStar Pro PDF Optimizer');
      doc.setCreator('NorthStar Pro');
    }
    const bytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
    const outName = `${stripExtension(sanitizeFilename(file.originalname, 'document'))}_optimized.pdf`;

    await recordActivity(req.user?._id, {
      type: 'pdf-compress',
      fileCount: 1,
      inputBytes: file.size,
      outputBytes: bytes.length,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Content-Disposition', contentDisposition(outName));
    res.setHeader('X-Original-Bytes', String(file.size));
    res.setHeader('X-Output-Bytes', String(bytes.length));
    return res.send(Buffer.from(bytes));
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * POST /api/pdf/split — Pro: split PDF into individual pages or ranges (ZIP)
 * ------------------------------------------------------------------ */
router.post('/split', uploadLimiter, requireAuth, requireVerified, requireFeature('pdf_split'), pdfUpload, async (req, res, next) => {
  try {
    const { file, doc } = await loadSinglePdf(req);
    const total = doc.getPageCount();
    const base = stripExtension(sanitizeFilename(file.originalname, 'document'));
    const rangesRaw = String(req.body?.ranges || '').trim();

    const groups = [];
    if (!rangesRaw) {
      for (let i = 1; i <= total; i += 1) {
        groups.push({ label: `page_${i}`, pages: [i] });
      }
    } else {
      const parts = rangesRaw.split(',').map((s) => s.trim()).filter(Boolean);
      for (const part of parts) {
        const selected = parsePageSelection(part, total);
        groups.push({ label: `pages_${part.replace(/\s+/g, '')}`, pages: selected });
      }
    }

    const zip = new JSZip();
    let totalOutputBytes = 0;
    for (let idx = 0; idx < groups.length; idx += 1) {
      const g = groups[idx];
      const out = await PDFDocument.create();
      const copied = await out.copyPages(doc, g.pages.map((p) => p - 1));
      copied.forEach((p) => out.addPage(p));
      const bytes = await out.save({ useObjectStreams: true });
      totalOutputBytes += bytes.length;
      zip.file(`${base}_${g.label}.pdf`, Buffer.from(bytes));
    }

    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
    await recordActivity(req.user?._id, {
      type: 'pdf-split',
      fileCount: groups.length,
      inputBytes: file.size,
      outputBytes: totalOutputBytes,
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('Content-Disposition', contentDisposition(`${base}_split.zip`));
    return res.send(zipBuffer);
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * POST /api/pdf/rotate — Pro: rotate pages by 90, 180, or 270 degrees
 * ------------------------------------------------------------------ */
router.post('/rotate', uploadLimiter, requireAuth, requireVerified, requireFeature('pdf_rotate'), pdfUpload, async (req, res, next) => {
  try {
    const { file, doc } = await loadSinglePdf(req);
    const angle = Number(req.body?.angle ?? 90);
    if (![90, 180, 270].includes(angle)) {
      throw new HttpError(400, 'Rotation angle must be 90, 180, or 270.');
    }

    const selected = parsePageSelection(req.body?.pages || 'all', doc.getPageCount());
    const allPages = doc.getPages();
    for (const pNum of selected) {
      const page = allPages[pNum - 1];
      const current = page.getRotation().angle || 0;
      page.setRotation(degrees((current + angle) % 360));
    }

    const bytes = await doc.save({ useObjectStreams: true });
    const outName = `${stripExtension(sanitizeFilename(file.originalname, 'document'))}_rotated.pdf`;

    await recordActivity(req.user?._id, {
      type: 'pdf-rotate',
      fileCount: 1,
      inputBytes: file.size,
      outputBytes: bytes.length,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Content-Disposition', contentDisposition(outName));
    return res.send(Buffer.from(bytes));
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * POST /api/pdf/extract — Pro: extract specific pages into a new PDF
 * ------------------------------------------------------------------ */
router.post('/extract', uploadLimiter, requireAuth, requireVerified, requireFeature('pdf_extract'), pdfUpload, async (req, res, next) => {
  try {
    const { file, doc } = await loadSinglePdf(req);
    const selected = parsePageSelection(req.body?.pages, doc.getPageCount());

    const out = await PDFDocument.create();
    const copied = await out.copyPages(doc, selected.map((p) => p - 1));
    copied.forEach((p) => out.addPage(p));
    out.setProducer('NorthStar Pro');

    const bytes = await out.save({ useObjectStreams: true });
    const outName = `${stripExtension(sanitizeFilename(file.originalname, 'document'))}_extracted.pdf`;

    await recordActivity(req.user?._id, {
      type: 'pdf-extract',
      fileCount: 1,
      inputBytes: file.size,
      outputBytes: bytes.length,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Content-Disposition', contentDisposition(outName));
    res.setHeader('X-Page-Count', String(selected.length));
    return res.send(Buffer.from(bytes));
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * POST /api/pdf/organize — Pro: reorder / duplicate / remove pages
 * ------------------------------------------------------------------ */
router.post('/organize', uploadLimiter, requireAuth, requireVerified, requireFeature('pdf_organize'), pdfUpload, async (req, res, next) => {
  try {
    const { file, doc } = await loadSinglePdf(req);
    const total = doc.getPageCount();

    let order = req.body?.order;
    if (typeof order === 'string') {
      try {
        order = JSON.parse(order);
      } catch {
        order = order.split(',').map((s) => Number(s.trim()));
      }
    }
    if (!Array.isArray(order) || order.length === 0) {
      throw new HttpError(400, 'Provide an array of 1-based page numbers in "order".');
    }

    const indices = order.map((n) => {
      const num = Number(n);
      if (!Number.isInteger(num) || num < 1 || num > total) {
        throw new HttpError(400, `Invalid page number "${n}". Document has ${total} pages.`);
      }
      return num - 1;
    });

    const out = await PDFDocument.create();
    const copied = await out.copyPages(doc, indices);
    copied.forEach((p) => out.addPage(p));
    out.setProducer('NorthStar Pro');

    const bytes = await out.save({ useObjectStreams: true });
    const outName = `${stripExtension(sanitizeFilename(file.originalname, 'document'))}_organized.pdf`;

    await recordActivity(req.user?._id, {
      type: 'pdf-organize',
      fileCount: 1,
      inputBytes: file.size,
      outputBytes: bytes.length,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Content-Disposition', contentDisposition(outName));
    res.setHeader('X-Page-Count', String(indices.length));
    return res.send(Buffer.from(bytes));
  } catch (error) {
    return next(error);
  }
});

/* ------------------------------------------------------------------ *
 * Unimplemented Pro PDF routes — strictly gated by requireFeature
 * ------------------------------------------------------------------ */
for (const [path, featureKey] of [
  ['/protect', 'pdf_protect'],
  ['/unlock', 'pdf_unlock'],
  ['/ocr', 'ocr'],
  ['/to-word', 'pdf_to_word'],
  ['/to-excel', 'pdf_to_excel'],
]) {
  router.post(
    path,
    uploadLimiter,
    requireAuth,
    requireVerified,
    requireFeature(featureKey, { consumeQuota: false }),
    (req, res) => res.status(501).json({
      code: 'FEATURE_COMING_SOON',
      error: 'This tool is currently in development.',
    }),
  );
}

module.exports = router;
