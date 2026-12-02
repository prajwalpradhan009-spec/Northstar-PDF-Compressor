const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const config = require('../config/env');
const { HttpError } = require('./validate');

/**
 * Isolated, temporary server-side file store.
 *
 * Designed for ephemeral hosts like Render Free:
 * - Files live strictly in `os.tmpdir()/northstar-image-tmp` with random IDs.
 * - Client-supplied filenames are never used on disk.
 * - Input files are deleted immediately after processing; output files expire
 *   after `config.image.tempTtlMs` (default 60 minutes) or via DELETE /cleanup.
 */
const TEMP_ROOT = path.join(os.tmpdir(), 'northstar-image-tmp');

/** Map<storageKey, { key, diskPath, ownerId, kind, originalName, downloadName, mime, size, expiresAt, createdAt }> */
const entries = new Map();
let reservedBytes = 0;
const maxStoreBytes = Math.max(1, Number(process.env.IMAGE_TEMP_MAX_MB) || 256) * 1024 * 1024;
let dirReady = false;
let sweepTimer = null;

async function ensureDir() {
  if (dirReady) return;
  await fsp.mkdir(TEMP_ROOT, { recursive: true, mode: 0o700 });
  dirReady = true;
  startSweeper();
}

function startSweeper() {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    sweepExpired().catch(() => {});
  }, 5 * 60 * 1000);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();
}

function safeExt(ext = 'bin') {
  const clean = String(ext).toLowerCase().replace(/[^a-z0-9]/g, '');
  return clean || 'bin';
}

async function saveBuffer({
  buffer,
  ownerId,
  kind = 'output', // 'upload' | 'output' | 'zip'
  ext = 'bin',
  originalName = 'file',
  downloadName = 'file',
  mime = 'application/octet-stream',
  ttlMs = config.image.tempTtlMs,
}) {
  await ensureDir();
  const id = crypto.randomUUID();
  const storageKey = `${id}.${safeExt(ext)}`;
  const diskPath = path.join(TEMP_ROOT, storageKey);

  if (reservedBytes + buffer.length > maxStoreBytes) {
    throw new HttpError(503, 'Temporary image storage is full. Try again after older downloads expire.');
  }
  reservedBytes += buffer.length;
  try {
    await fsp.writeFile(diskPath, buffer, { mode: 0o600, flag: 'wx' });
  } catch (error) {
    reservedBytes -= buffer.length;
    await fsp.unlink(diskPath).catch(() => {});
    throw error;
  }

  const now = Date.now();
  const record = {
    key: storageKey,
    fileId: id,
    diskPath,
    ownerId: String(ownerId),
    kind,
    originalName,
    downloadName,
    mime,
    size: buffer.length,
    createdAt: now,
    expiresAt: now + ttlMs,
  };
  entries.set(storageKey, record);
  return record;
}

async function lookup(storageKey, ownerId) {
  const safeKey = path.basename(String(storageKey || ''));
  const record = entries.get(safeKey);
  if (!record) return null;
  if (record.ownerId !== String(ownerId)) return 'forbidden';
  if (record.expiresAt <= Date.now()) {
    await removeEntry(safeKey);
    return null;
  }
  return record;
}

async function readEntry(storageKey, ownerId) {
  const record = await lookup(storageKey, ownerId);
  if (!record || record === 'forbidden') return record;
  try {
    const buffer = await fsp.readFile(record.diskPath);
    return { record, buffer };
  } catch {
    await removeEntry(record.key);
    return null;
  }
}

async function findByFileId(fileId, ownerId) {
  const targetId = String(fileId || '');
  for (const record of entries.values()) {
    if (record.kind !== 'upload' || record.fileId !== targetId) continue;
    if (record.ownerId !== String(ownerId)) return 'forbidden';
    if (record.expiresAt <= Date.now()) {
      await removeEntry(record.key);
      return null;
    }
    try {
      const buffer = await fsp.readFile(record.diskPath);
      return { record, buffer };
    } catch {
      await removeEntry(record.key);
      return null;
    }
  }
  return null;
}

async function removeEntry(storageKey) {
  const safeKey = path.basename(String(storageKey || ''));
  const record = entries.get(safeKey);
  if (!record) return;
  entries.delete(safeKey);
  reservedBytes -= record.size;
  const diskPath = record.diskPath;
  await fsp.unlink(diskPath).catch(() => {});
}

async function cleanupOwner(ownerId, { kind = null, keys = null } = {}) {
  const uid = String(ownerId);
  const targetKeys = Array.isArray(keys) ? new Set(keys.map((k) => path.basename(String(k)))) : null;
  let removed = 0;

  for (const [key, record] of entries.entries()) {
    if (record.ownerId !== uid) continue;
    if (kind && record.kind !== kind) continue;
    if (targetKeys && !targetKeys.has(key) && !targetKeys.has(record.fileId)) continue;
    await removeEntry(key);
    removed += 1;
  }
  return removed;
}

async function sweepExpired() {
  const now = Date.now();
  for (const [key, record] of entries.entries()) {
    if (record.expiresAt <= now) {
      await removeEntry(key);
    }
  }
  // Also prune orphaned files on disk older than max TTL (e.g. after crash/restart).
  if (!fs.existsSync(TEMP_ROOT)) return;
  const files = await fsp.readdir(TEMP_ROOT).catch(() => []);
  const maxAge = Math.max(config.image.tempTtlMs, 60 * 60 * 1000);
  for (const name of files) {
    if (entries.has(name)) continue;
    const full = path.join(TEMP_ROOT, name);
    const stat = await fsp.stat(full).catch(() => null);
    if (stat && now - stat.mtimeMs > maxAge) {
      await fsp.unlink(full).catch(() => {});
    }
  }
}

module.exports = {
  TEMP_ROOT,
  saveBuffer,
  readEntry,
  lookup,
  findByFileId,
  removeEntry,
  cleanupOwner,
  sweepExpired,
};
