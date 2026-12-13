const mongoose = require('mongoose');
const { DEFAULT_PLAN_LIMITS, DEFAULT_PRO_FEATURES } = require('../lib/featureCatalog');

/**
 * Singleton configuration document for admin-managed Pro feature flags
 * and Free/Pro plan limits.
 */
const planConfigSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    limits: {
      FREE: {
        pdfMaxFiles: { type: Number, default: DEFAULT_PLAN_LIMITS.FREE.pdfMaxFiles },
        pdfMaxUploadMb: { type: Number, default: DEFAULT_PLAN_LIMITS.FREE.pdfMaxUploadMb },
        pdfMaxPages: { type: Number, default: DEFAULT_PLAN_LIMITS.FREE.pdfMaxPages },
        imageMaxFiles: { type: Number, default: DEFAULT_PLAN_LIMITS.FREE.imageMaxFiles },
        imageMaxUploadMb: { type: Number, default: DEFAULT_PLAN_LIMITS.FREE.imageMaxUploadMb },
        imageMaxDimension: { type: Number, default: DEFAULT_PLAN_LIMITS.FREE.imageMaxDimension },
        dailyProOps: { type: Number, default: DEFAULT_PLAN_LIMITS.FREE.dailyProOps },
      },
      PRO: {
        pdfMaxFiles: { type: Number, default: DEFAULT_PLAN_LIMITS.PRO.pdfMaxFiles },
        pdfMaxUploadMb: { type: Number, default: DEFAULT_PLAN_LIMITS.PRO.pdfMaxUploadMb },
        pdfMaxPages: { type: Number, default: DEFAULT_PLAN_LIMITS.PRO.pdfMaxPages },
        imageMaxFiles: { type: Number, default: DEFAULT_PLAN_LIMITS.PRO.imageMaxFiles },
        imageMaxUploadMb: { type: Number, default: DEFAULT_PLAN_LIMITS.PRO.imageMaxUploadMb },
        imageMaxDimension: { type: Number, default: DEFAULT_PLAN_LIMITS.PRO.imageMaxDimension },
        dailyProOps: { type: Number, default: DEFAULT_PLAN_LIMITS.PRO.dailyProOps },
      },
    },
    featureOverrides: {
      type: mongoose.Schema.Types.Mixed,
      default: () => Object.fromEntries(
        DEFAULT_PRO_FEATURES.map((f) => [f.key, { enabled: f.enabled, status: f.status }]),
      ),
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, minimize: false },
);

module.exports = mongoose.models.PlanConfig || mongoose.model('PlanConfig', planConfigSchema);
