const config = require('../config/env');
const db = require('../config/db');
const Subscription = require('../models/Subscription');
const { devStore } = require('./devStore');
const { HttpError } = require('./validate');

async function reserveGeneration(userId, proLimit) {
  const today = new Date().toISOString().slice(0, 10);
  const aiLimit = config.ai.dailyRequests;
  const exhausted = new HttpError(429, 'Your daily generation or Pro usage limit has been reached. It resets at 00:00 UTC.');
  if (db.isConnected()) {
    const todayCount = (date, count) => ({ $cond: [
      { $eq: [date, today] }, { $ifNull: [count, 0] }, 0,
    ] });
    const aiCount = todayCount('$dailyAiDate', '$dailyAiCount');
    const proCount = todayCount('$dailyProOpsDate', '$dailyProOpsCount');
    const checks = [{ $lt: [aiCount, aiLimit] }];
    if (proLimit > 0) checks.push({ $lt: [proCount, proLimit] });
    const update = await Subscription.updateOne({
      user: userId, status: 'PRO_ACTIVE', $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      $expr: { $and: checks },
    }, [{ $set: {
      dailyAiDate: today, dailyAiCount: { $add: [aiCount, 1] },
      dailyProOpsDate: today, dailyProOpsCount: { $add: [proCount, 1] },
    } }]);
    if (!update.modifiedCount) throw exhausted;
    return;
  }
  if (config.isProduction) throw new HttpError(503, 'Usage accounting is temporarily unavailable.');
  const sub = await devStore.getSubscriptionByUserId(userId);
  if (sub?.status !== 'PRO_ACTIVE' || (sub.expiresAt && new Date(sub.expiresAt) <= new Date())) {
    throw new HttpError(403, 'An active Pro subscription is required.');
  }
  const aiCount = sub.dailyAiDate === today ? sub.dailyAiCount || 0 : 0;
  const proCount = sub.dailyProOpsDate === today ? sub.dailyProOpsCount || 0 : 0;
  if (aiCount >= aiLimit || (proLimit > 0 && proCount >= proLimit)) throw exhausted;
  Object.assign(sub, { dailyAiDate: today, dailyAiCount: aiCount + 1, dailyProOpsDate: today, dailyProOpsCount: proCount + 1 });
  await devStore.saveSubscription(sub);
}

module.exports = { reserveGeneration };
