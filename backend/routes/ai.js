const express = require('express');
const multer = require('multer');
const config = require('../config/env');
const { requireAuth, requireVerified } = require('../middleware/auth');
const { requireFeature, requireProSubscription } = require('../middleware/subscription');
const { assertFilesAreGenuine } = require('../middleware/upload');
const { HttpError } = require('../lib/validate');
const { readPdf } = require('../lib/aiPdf');
const { generate, buildTask } = require('../lib/aiGeneration');
const { reserveGeneration } = require('../lib/aiQuota');

const router = express.Router();
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.use(requireAuth, requireVerified, requireProSubscription);
router.post('/assistant', requireFeature('ai_pdf_assistant', { consumeQuota: false }), (_req, res) =>
  res.status(501).json({ error: 'AI PDF Assistant is in development.' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: config.ai.maxUploadMb * 1024 ** 2, fields: 2, parts: 4, fieldSize: 64 },
}).single('files');
let inFlight = 0;
function uploadPdf(req, res, next) {
  if (inFlight >= 2) return next(new HttpError(429, 'The AI studio is busy. Please retry shortly.'));
  inFlight++;
  res.once('close', () => { inFlight--; });
  upload(req, res, error => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, 'Upload a PDF under ' + config.ai.maxUploadMb + ' MB.'));
    return next(new HttpError(400, 'Upload one PDF in the files field with valid generation settings.'));
  });
}

for (const [tool, feature] of Object.entries({ summarize: 'ai_summarization', notes: 'ai_notes', mcq: 'ai_mcq_generator' })) {
  router.post('/' + tool, requireFeature(feature, { consumeQuota: false }), uploadPdf, async (req, res, next) => {
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const stream = req.get('Accept') === 'application/x-ndjson';
    const send = event => res.write(JSON.stringify(event) + '\n');
    try {
      const task = buildTask(tool, req.body);
      await assertFilesAreGenuine(req.file ? [req.file] : [], {
        label: 'pdf', maxTotalBytes: Math.min(config.ai.maxUploadMb, req.planLimits.pdfMaxUploadMb) * 1024 ** 2,
      });
      if (stream) {
        res.set({ 'Content-Type': 'application/x-ndjson', 'X-Accel-Buffering': 'no' });
        send({ phase: 'reading' });
      }
      const { text, emptyPages } = await readPdf(req.file.buffer, Math.min(config.pdf.maxPages, req.planLimits.pdfMaxPages), controller.signal);
      const result = await generate(tool, task, text, {
        signal: controller.signal,
        reserve: async () => {
          await reserveGeneration(req.user._id, req.planLimits.dailyProOps);
          if (stream) send({ phase: 'generating' });
        },
      });
      if (stream) { send({ result, emptyPages }); res.end(); }
      else res.json({ result, emptyPages });
    } catch (error) {
      if (res.destroyed) return;
      if (!res.headersSent) return next(error);
      send({ error: error instanceof HttpError ? error.message : 'Generation failed. Please retry.', status: error.status || 500 });
      res.end();
    }
  });
}

module.exports = router;
