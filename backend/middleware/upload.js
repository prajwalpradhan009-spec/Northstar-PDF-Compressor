const multer = require('multer');
const config = require('../config/env');
const { HttpError } = require('../lib/validate');

/**
 * Memory-bounded Multer upload middleware with real magic-byte + `file-type`
 * content verification. Never trusts filenames or declared Content-Type alone.
 */
const storage = multer.memoryStorage();

/** A fixed byte cost per non-file part, used for accurate total-size limits. */
const PART_OVERHEAD_BYTES = 1024 * 1024;

let fileTypeLoader = null;
async function getFileTypeFromBuffer() {
  if (!fileTypeLoader) {
    fileTypeLoader = import('file-type').then((mod) => mod.fileTypeFromBuffer);
  }
  return fileTypeLoader;
}

function makeUploader({ maxFiles, maxFileBytes, maxTotalBytes, label }) {
  return multer({
    storage,
    limits: {
      fileSize: maxFileBytes,
      files: maxFiles,
      parts: maxFiles + 33,
      fields: 32,
      fieldSize: 64 * 1024,
      headerPairs: 2000,
    },
    fileFilter(req, file, cb) {
      // Image batches report errors per file after inspecting the actual bytes.
      // Multer still enforces the file count and size before that inspection.
      if (label === 'image') return cb(null, true);
      const declared = (file.mimetype || '').toLowerCase();
      const ext = (file.originalname || '').split('.').pop().toLowerCase();
      const allowed = LABELS[label];
      if (allowed.mimes.includes(declared) || allowed.exts.includes(ext)) {
        return cb(null, true);
      }
      return cb(new HttpError(415, `Unsupported file format. ${label} accepts ${allowed.display}.`));
    },
  }).array('files', maxFiles);
}

const LABELS = {
  pdf: { mimes: ['application/pdf', 'application/x-pdf'], exts: ['pdf'], display: 'PDF files only' },
  image: {
    mimes: [
      'image/jpeg',
      'image/jpg',
      'image/pjpeg',
      'image/png',
      'image/webp',
      'image/x-webp',
      'image/avif',
    ],
    exts: ['jpg', 'jpeg', 'png', 'webp', 'avif'],
    display: 'JPG, PNG, WEBP and AVIF images only',
  },
};

function isPdfBuffer(buffer) {
  const window = buffer.subarray(0, 1024).toString('latin1');
  return window.includes('%PDF-');
}

function detectImageFormatMagic(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
    && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46
    && buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) {
    return 'webp';
  }
  // ISO BMFF AVIF box: bytes 4..8 == 'ftyp' and brand contains 'avif' or 'avis'
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const headerSlice = buffer.subarray(8, Math.min(buffer.length, 64)).toString('ascii');
    if (headerSlice.includes('avif') || headerSlice.includes('avis')) return 'avif';
  }
  return null;
}

async function detectImageFormat(buffer) {
  try {
    const fileTypeFromBuffer = await getFileTypeFromBuffer();
    const detected = await fileTypeFromBuffer(buffer);
    if (detected?.ext) {
      const normalized = detected.ext === 'jpg' ? 'jpeg' : detected.ext;
      if (['jpeg', 'png', 'webp', 'avif'].includes(normalized)) return normalized;
      return null;
    }
  } catch {
    // Fall back to explicit magic-byte sniffing if file-type fails on edge buffers.
  }
  return detectImageFormatMagic(buffer);
}

/**
 * Verify that each buffered file really matches its claimed category and fits
 * the total batch budget. Throws an HttpError otherwise.
 */
async function assertFilesAreGenuine(files, { label, maxTotalBytes }) {
  if (!files || files.length === 0) {
    throw new HttpError(400, `No ${label === 'pdf' ? 'PDF' : 'image'} files were uploaded.`);
  }

  const allowed = LABELS[label];
  let total = 0;

  for (const file of files) {
    total += file.size;
    if (total > maxTotalBytes) {
      throw new HttpError(413, `Upload is too large. Keep the whole batch under ${Math.round(maxTotalBytes / 1024 / 1024)} MB.`);
    }
    if (file.size === 0) {
      throw new HttpError(400, `"${file.originalname}" is empty.`);
    }

    if (label === 'pdf') {
      if (!isPdfBuffer(file.buffer)) {
        throw new HttpError(415, `"${file.originalname}" is not a valid PDF. The file content does not match a PDF.`);
      }
    } else {
      const detected = await detectImageFormat(file.buffer);
      if (!detected || !config.image.allowedFormats.includes(detected)) {
        throw new HttpError(415, `"${file.originalname}" is not a valid image. ${allowed.display}.`);
      }
      file.detectedFormat = detected;
    }
  }
}

/**
 * Validate a single image buffer without aborting an entire batch.
 * Returns { ok: true, format } or { ok: false, error, status }.
 */
async function validateSingleImageFile(file) {
  if (!file || !file.buffer || file.size === 0) {
    return { ok: false, status: 400, error: `"${file?.originalname || 'file'}" is empty.` };
  }
  const detected = await detectImageFormat(file.buffer);
  if (!detected || !config.image.allowedFormats.includes(detected)) {
    return {
      ok: false,
      status: 415,
      error: `"${file.originalname}" is not a valid supported image (${LABELS.image.display}).`,
    };
  }
  file.detectedFormat = detected;
  return { ok: true, format: detected };
}

function uploadErrorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const mb = config[err.field === 'files' && req.uploadLabel === 'image' ? 'image' : 'pdf'].maxUploadMb;
      return res.status(413).json({ error: `That file is too large. The limit is ${mb} MB per file.` });
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_PART_COUNT') {
      const limit = req.uploadLabel === 'image' ? config.image.maxFiles : config.pdf.maxFiles;
      return res.status(413).json({ error: `Too many files. You can upload up to ${limit} at a time.` });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ error: 'Unexpected file field. Use the "files" field.' });
    }
    return res.status(400).json({ error: 'The upload could not be processed.' });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details, ...(err.code ? { code: err.code } : {}) });
  }
  return next(err);
}

const uploadPdfFiles = makeUploader({
  label: 'pdf',
  maxFiles: config.pdf.maxFiles,
  maxFileBytes: config.pdf.maxUploadBytes,
  maxTotalBytes: config.pdf.maxTotalBytes + PART_OVERHEAD_BYTES,
});

const uploadImageFiles = makeUploader({
  label: 'image',
  maxFiles: config.image.maxFiles,
  maxFileBytes: config.image.maxUploadBytes,
  maxTotalBytes: config.image.maxTotalBytes + PART_OVERHEAD_BYTES,
});

const pdfUpload = (req, res, next) => { req.uploadLabel = 'pdf'; uploadPdfFiles(req, res, next); };
const imageUpload = (req, res, next) => { req.uploadLabel = 'image'; uploadImageFiles(req, res, next); };

module.exports = {
  pdfUpload,
  imageUpload,
  uploadErrorHandler,
  assertFilesAreGenuine,
  validateSingleImageFile,
  isPdfBuffer,
  detectImageFormat,
  LABELS,
};
