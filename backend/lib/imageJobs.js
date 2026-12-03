const path = require('node:path');
const { fork } = require('node:child_process');
const { HttpError } = require('./validate');

// Admit one batch before Multer allocates buffers. Waiting connections retain no image buffers here.
const waiting = new Set();
let active = false;
function admit(req, res, next) {
  if (active && waiting.size >= 3) return res.status(503).json({ error: 'The image queue is full. Retry shortly.' });
  const controller = new AbortController();
  req.imageSignal = controller.signal;
  let running = false;
  let waitTimer;
  const start = () => {
    clearTimeout(waitTimer);
    waiting.delete(start);
    running = active = true;
    next();
  };
  res.once('close', () => {
    controller.abort();
    clearTimeout(waitTimer);
    waiting.delete(start);
    if (running) {
      active = false;
      waiting.values().next().value?.();
    }
  });
  if (active) {
    waiting.add(start);
    waitTimer = setTimeout(() => {
      waiting.delete(start);
      res.status(503).json({ error: 'The image queue is busy. Please retry.' });
    }, 30000);
  } else start();
}

function runWorker(task, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = fork(path.join(__dirname, 'imageWorker.js'), [], {
      serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const stop = () => finish(new HttpError(499, 'Processing cancelled.'));
    const timer = setTimeout(() => finish(new HttpError(503, 'Encoding timed out. Try a smaller image.')),
      Math.max(1, Number(process.env.IMAGE_TIMEOUT_SECONDS) || 60) * 1000);
    let settled = false;
    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      child.kill();
      if (error) reject(error);
      else resolve(result);
    }
    signal.addEventListener('abort', stop, { once: true });
    child.once('error', () => finish(new HttpError(503, 'Image worker unavailable.')));
    child.once('exit', () => finish(new HttpError(503, 'Image processing was interrupted.')));
    child.once('message', ({ result, error, status }) => finish(error && new HttpError(status, error), result));
    child.send(task);
  });
}

const encode = (file, settings, signal) => runWorker({ file, settings, operation: 'encode' }, signal);
const inspect = (file, signal) => runWorker({ file, operation: 'inspect' }, signal);
module.exports = { admit, encode, inspect };
