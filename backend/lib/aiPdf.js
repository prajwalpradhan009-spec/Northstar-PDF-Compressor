const { Worker } = require('node:worker_threads');
const { HttpError } = require('./validate');
const config = require('../config/env');

function readPdf(buffer, maxPages, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(require.resolve('./aiPdfWorker'), {
      workerData: { bytes: buffer, maxPages, maxBytes: config.ai.inputTokens },
      resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    const abort = () => finish(new HttpError(408, 'PDF reading was interrupted. Try a smaller document.'));
    const timeout = setTimeout(abort, 30000);
    function finish(error, result) {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
      worker.removeAllListeners('exit');
      void worker.terminate();
      if (error) reject(error);
      else resolve(result);
    }
    signal?.addEventListener('abort', abort, { once: true });
    worker.once('message', result => finish(result.error && new HttpError(result.status, result.error), result));
    worker.once('error', () => finish(new HttpError(422, 'This PDF is too complex to read. Try a shorter excerpt.')));
    worker.once('exit', () => finish(new HttpError(422, 'PDF reading ended unexpectedly.')));
  });
}

module.exports = { readPdf };
