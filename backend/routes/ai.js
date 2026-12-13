const express = require('express');
const { requireAuth, requireVerified } = require('../middleware/auth');
const { requireFeature } = require('../middleware/subscription');

const router = express.Router();

const AI_ENDPOINTS = [
  ['/assistant', 'ai_pdf_assistant'],
  ['/summarize', 'ai_summarization'],
  ['/notes', 'ai_notes'],
  ['/mcq', 'ai_mcq_generator'],
];

for (const [path, featureKey] of AI_ENDPOINTS) {
  router.post(
    path,
    requireAuth,
    requireVerified,
    requireFeature(featureKey, { consumeQuota: false }),
    (req, res) => res.status(501).json({
      code: 'FEATURE_COMING_SOON',
      error: 'This AI tool is not yet available.',
    }),
  );
}

module.exports = router;
