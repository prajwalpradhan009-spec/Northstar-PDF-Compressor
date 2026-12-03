const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const path = require('node:path');
const { compressImage, parseSettings, inspectImage, validateStagedImage } = require('../lib/imageEngine');
const { encode } = require('../lib/imageJobs');
const { validateSingleImageFile } = require('../middleware/upload');

const rgba = Buffer.alloc(128 * 90 * 4);
for (let i = 0; i < rgba.length; i++) rgba[i] = (i * 37 + (i >> 6)) % 256;
const png = sharp(rgba, { raw: { width: 128, height: 90, channels: 4 } })
  .png({ compressionLevel: 0 }).toBuffer();
const file = buffer => ({ originalname: 'test.png', buffer, size: buffer.length });
const run = async (options, input = png) =>
  compressImage(file(await input), parseSettings({ computeSsim: false, ...options }));

test('Oxipng reduces an uncompressed RGBA PNG with identical decoded pixels, including alpha zero', async () => {
  const result = await run({ mode: 'small', maxOutputSize: 1 });
  assert.ok(result.compressedSize < (await png).length);
  assert.equal(result.qualityUsed, null);
  assert.equal(result.targetSizeMet, result.buffer.length <= 1000);
  assert.deepEqual(await sharp(result.buffer).ensureAlpha().raw().toBuffer(), rgba);
});

for (const format of ['jpeg', 'webp', 'avif']) {
  test(format + ' output decodes at reported dimensions and byte count', async () => {
    const result = await run({ format });
    assert.equal(result.compressedSize, result.buffer.length);
    const { info } = await sharp(result.buffer).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [result.width, result.height]);
    const meta = await sharp(result.buffer).metadata();
    if (format === 'jpeg') {
      assert.equal(meta.isProgressive, true);
      assert.equal(meta.chromaSubsampling, '4:4:4');
    } else assert.ok(meta.hasAlpha);
  });
}
test('retains ICC profile while applying EXIF rotation and removing private EXIF', async () => {
  const original = await sharp(await png).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const result = await run({ format: 'jpeg' }, original);
  const meta = await sharp(result.buffer).metadata();
  assert.deepEqual([meta.width, meta.height], [90, 128]);
  assert.ok(meta.icc);
  assert.equal(meta.exif, undefined);
  const kept = await run({ preserveMetadata: true }, original);
  const withExif = await sharp(kept.buffer).metadata();
  assert.ok(withExif.exif);
  assert.ok(!withExif.orientation || withExif.orientation === 1);
});
test('bounded target search respects preset floor on large landscape photograph', async () => {
  const input = await sharp(path.join(__dirname, '../../frontend/public/alpine-field.webp'))
    .resize(3000, 2000, { fit: 'cover' }).jpeg({ quality: 100 }).toBuffer();
  const result = await run({ mode: 'balanced', maxOutputSize: 1 }, input);
  assert.equal(result.targetSizeMet, false);
  assert.ok(result.qualityUsed >= 80 && result.qualityUsed <= 82);
  assert.deepEqual([result.width, result.height], [3000, 2000]);
});
test('rejects excessive dimensions, truncated images and unsupported signatures', async () => {
  const wide = await sharp({ create: { width: 12000, height: 1, channels: 3, background: 'red' } }).png().toBuffer();
  await assert.rejects(inspectImage(wide), /limit/);
  await assert.rejects(run({}, (await png).subarray(0, 18)));
  assert.equal((await validateSingleImageFile(file(Buffer.from('no image')))).ok, false);
});

test('a tight target preserves the exact custom JPEG quality and dimensions', async () => {
  const image = await sharp(path.join(__dirname, '../../frontend/public/alpine-field.webp'))
    .jpeg({ quality: 100 }).toBuffer();
  const options = { mode: 'custom', format: 'jpeg', quality: 89 };
  const normal = await run(options, image);
  const constrained = await run({ ...options, maxOutputSize: 1 }, image);
  assert.equal(constrained.targetSizeMet, false);
  assert.deepEqual(constrained.buffer, normal.buffer);
  assert.equal(constrained.qualityUsed, 89);
  assert.match(constrained.warning, /quality/);
});

test('retains an eligible original JPEG when it already meets the requested size', async () => {
  const buffer = await sharp(await png).jpeg().toBuffer();
  const result = await run({ maxOutputSize: Math.ceil(buffer.length / 1000) }, buffer);
  assert.equal(result.alreadyOptimized, true);
  assert.deepEqual(result.buffer, buffer);
});

test('staging rejects a truncated pixel stream even when its dimensions are readable', async () => {
  const source = await sharp(await png).jpeg().toBuffer();
  const truncated = source.subarray(0, Math.floor(source.length * 0.8));
  assert.equal((await inspectImage(truncated)).width, 128);
  await assert.rejects(validateStagedImage(file(truncated)), /unreadable/);
});

test('target scaling respects the explicitly requested output proportions', async () => {
  const options = { mode: 'custom', quality: 92, format: 'jpeg', maxWidth: 100, maxHeight: 35,
    lockAspectRatio: false, maxOutputSize: 1 };
  const full = await run(options);
  const scaled = await run({ ...options, allowResizeForTarget: true });
  assert.deepEqual([full.width, full.height], [100, 35]);
  assert.ok(full.compressedSize > 1000);
  assert.ok(scaled.targetSizeMet);
  assert.ok(Math.abs(scaled.width / scaled.height - 100 / 35) < 0.2);
  assert.equal(scaled.qualityUsed, 92);
  const largerBounds = await run({ format: 'webp', maxWidth: 400, maxHeight: 400 });
  assert.deepEqual([largerBounds.width, largerBounds.height], [128, 90]);
});

for (const format of ['webp', 'avif']) {
  test('reads an actual ' + format + ' input and computes an optional SSIM estimate', async () => {
    const input = await sharp(await png).toFormat(format).toBuffer();
    const result = await run({ format: 'png', computeSsim: true }, input);
    assert.equal(result.originalFormat, format);
    const pixels = await sharp(result.buffer).raw().toBuffer();
    assert.deepEqual(pixels, await sharp(input).raw().toBuffer());
    assert.equal(result.ssim.score, 1);
    assert.equal(result.savedBytes, input.length - result.buffer.length);
  });
}
test('cancellation interrupts an active encoder', async () => {
  const controller = new AbortController();
  const job = encode(file(await png), parseSettings({ format: 'avif' }), controller.signal);
  controller.abort();
  await assert.rejects(job, /cancelled/);
});

for (const format of ['avif', 'webp']) {
  test(format + ' lossless mode preserves visible pixel values', async () => {
    const result = await run({ format, lossless: true, maxOutputSize: 1 });
    const pixels = await sharp(result.buffer).ensureAlpha().raw().toBuffer();
    for (let i = 0; i < rgba.length; i += 4) {
      assert.equal(pixels[i + 3], rgba[i + 3]);
      if (rgba[i + 3]) assert.deepEqual(pixels.subarray(i, i + 3), rgba.subarray(i, i + 3));
    }
    assert.equal(result.qualityUsed, null);
  });
}

test('only the owner can retrieve or remove an output and expired entries disappear', async () => {
  const store = require('../lib/tempStore');
  const options = { buffer: await png, ownerId: 'owner', ext: 'png' };
  const saved = await store.saveBuffer(options);
  try {
    assert.equal(await store.readEntry(saved.key, 'other'), 'forbidden');
    assert.equal(await store.cleanupOwner('other', { keys: [saved.key] }), 0);
    assert.deepEqual((await store.readEntry(saved.key, 'owner')).buffer, options.buffer);
  } finally { await store.removeEntry(saved.key); }
  const expired = await store.saveBuffer({ ...options, ttlMs: -1 });
  assert.equal(await store.lookup(expired.key, 'owner'), null);
});

test('queue admission skips disconnected clients before starting the next batch', () => {
  const { EventEmitter } = require('node:events');
  const { admit } = require('../lib/imageJobs');
  const order = [];
  const connections = [0, 1, 2].map(id => {
    const response = new EventEmitter();
    admit({}, response, () => order.push(id));
    return response;
  });
  assert.deepEqual(order, [0]);
  connections[1].emit('close');
  connections[0].emit('close');
  assert.deepEqual(order, [0, 2]);
  connections[2].emit('close');
});
