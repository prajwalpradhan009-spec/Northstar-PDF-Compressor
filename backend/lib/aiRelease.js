const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const config = require('../config/env');

const marker = path.join(config.rootDir, '.ai-ready.json');
function signature() {
  const { baseUrl, model, inputTokens, outputTokens } = config.ai;
  const hash = createHash('sha256').update(JSON.stringify([baseUrl, model, inputTokens, outputTokens]));
  for (const file of ['./aiPdfWorker', './aiPdf', './aiGeneration']) hash.update(fs.readFileSync(require.resolve(file)));
  return hash.digest('hex');
}
function isVerified() {
  try { return Boolean(config.ai.baseUrl) && JSON.parse(fs.readFileSync(marker, 'utf8')).signature === signature(); }
  catch { return false; }
}
module.exports = { marker, signature, isVerified };
