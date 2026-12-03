// Runs the production bundle against the real image and authentication routes,
// using the project's in-memory account store and a loopback-only HTTP server.
const express = require('express');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const { connect, getJson, sleep } = require('./browser-client');

Object.assign(process.env, {
  NODE_ENV: 'test', MONGODB_URI: ' ', EMAIL_PROVIDER: 'disabled', JWT_SECRET: randomUUID(),
  IMAGE_MAX_FILES: '5', IMAGE_MAX_UPLOAD_MB: '1',
});
const { devStore } = require('../lib/devStore');
const { ensureCsrfCookie, csrfProtection } = require('../middleware/csrf');
const { uploadErrorHandler } = require('../middleware/upload');
const app = express();
app.use(express.json(), require('cookie-parser')(), (req, res, next) => { ensureCsrfCookie(req, res); next(); }, csrfProtection);
app.use('/api/auth', require('../routes/auth'));
app.use('/api/image', require('../routes/image'));
app.use(uploadErrorHandler);
app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }));
const dist = path.resolve(__dirname, '../../frontend/dist');
app.use(express.static(dist));
app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));

// Executed in the browser so the requests use the session created through the UI.
async function checkStagedConversion() {
  const headers = { 'X-CSRF-Token': document.cookie.match(/northstar_csrf=([^;]+)/)[1] };
  const jsonHeaders = { ...headers, 'Content-Type': 'application/json' };
  const data = new FormData();
  const original = await (await fetch('/alpine-field.webp')).blob();
  data.append('files', new Blob([original], { type: 'application/octet-stream' }), 'mountain.bin');
  data.append('files', new Blob(['unreadable'], { type: 'text/plain' }), 'notes.txt');
  const upload = await fetch('/api/image/upload', { method: 'POST', headers, body: data });
  const { files, errors } = await upload.json();
  const convert = await fetch('/api/image/convert', { method: 'POST', headers: jsonHeaders,
    body: JSON.stringify({ fileIds: [files[0].fileId], format: 'avif', responseMode: 'download' }) });
  const { results: [result] } = await convert.json();
  const download = await fetch(result.downloadUrl);
  const output = await download.blob();
  const bitmap = await createImageBitmap(output);
  const matches = bitmap.width === result.width && bitmap.height === result.height && output.size === result.compressedSize;
  bitmap.close();
  const cleanup = await fetch('/api/image/cleanup', { method: 'DELETE', headers: jsonHeaders,
    body: JSON.stringify({ keys: [result.downloadFilename] }) });
  return [upload.status, files[0].format, errors[0].originalName, convert.status, output.type, matches,
    (await cleanup.json()).cleaned, (await fetch(result.downloadUrl)).status];
}

async function main() {
  const email = 'tester@northstar.test';
  const password = randomUUID();
  const user = await devStore.createUser({ name: 'Browser Tester', email, password });
  user.emailVerified = true;
  await user.save();
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'northstar-ui-'));
  const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
    '--user-data-dir=' + folder, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  let cdp;
  try {
    let port;
    for (let i = 0; i < 100 && !port; i++) {
      await sleep(100);
      port = await fs.readFile(path.join(folder, 'DevToolsActivePort'), 'utf8').then(v => v.split(/\s/)[0]).catch(() => '');
    }
    assert.ok(port, 'Chrome must expose a debugging endpoint');
    const [target] = await getJson('http://127.0.0.1:' + port + '/json/list');
    cdp = await connect(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 810, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Page.navigate', { url: origin + '/image-compressor' });
    await cdp.waitFor("document.querySelector('.ic-page')", 'image tool');
    const evaluate = exp => cdp.eval(exp);
    for (const scheme of ['dark', 'light']) {
      await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
      const darkPanel = "getComputedStyle(document.querySelector('.ic-settings-panel')).backgroundColor === 'rgb(25, 28, 32)'";
      await cdp.waitFor(scheme === 'dark' ? darkPanel : '!(' + darkPanel + ')', scheme + ' workspace palette');
    }
    const click = async selector => { await evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()'); };
    const clickText = async label => {
      const value = JSON.stringify(label);
      assert.ok(await evaluate("(() => {const b = [...document.querySelectorAll('button')].find(el => el.textContent.trim() === " + value + "); if (!b || b.disabled) return false; b.click(); return true;})()"), label);
    };
    const setInput = async (selector, value) => evaluate("(() => {const el = document.querySelector("
      + JSON.stringify(selector) + "); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el,"
      + JSON.stringify(value) + "); el.dispatchEvent(new Event('input',{bubbles:true}));})()");
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'fits mobile viewport');
    for (const width of [320, 768, 1024, 1440, 375]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 850, deviceScaleFactor: 1, mobile: width <= 768 });
      assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'viewport width ' + width);
    }
    await click('.nav-toggle');
    assert.ok(await evaluate("document.querySelector('.studio-nav-links').classList.contains('open')"));
    await click('.nav-toggle');
    await click('.ic-hero-actions a');
    await clickText('WEBP');
    for (const mode of ['Balanced', 'Small Size', 'Custom Quality', 'High Quality']) {
      await evaluate("[...document.querySelectorAll('.ic-mode-card')].find(el => el.textContent.startsWith(" + JSON.stringify(mode) + ")).click()");
    }
    const toggle = async text => evaluate("[...document.querySelectorAll('.check-row')].find(el => el.textContent.includes(" + JSON.stringify(text) + ")).querySelector('input').click()");
    await setInput('#quality-range', '94');
    assert.equal(await evaluate("document.querySelector('#quality-range').value"), '94');
    await toggle('Lossless encoding');
    assert.ok(await evaluate("document.querySelector('#quality-range').disabled"));
    await toggle('Lossless encoding');
    await toggle('Estimate structural');
    await toggle('Preserve EXIF');
    await toggle('Preserve original');
    await setInput('[aria-label="Width in pixels"]', '800');
    await toggle('Lock aspect ratio');
    await setInput('[aria-label="Height in pixels"]', '600');
    await clickText('1 MB');
    assert.equal(await evaluate("document.querySelector('select[aria-label]').value"), 'mb');
    await toggle('Allow dimension');
    await clickText('20 KB');
    await clickText('Clear');
    await clickText('Reset settings');
    await evaluate("window.addImages = async (bad = false) => { const blob = await (await fetch('/alpine-field.webp')).blob(); const dt = new DataTransfer(); dt.items.add(new File([blob],'alpine.webp',{type:'image/webp'}));dt.items.add(new File([bad ? 'invalid' : blob],'peak.webp',{type:'image/webp'})); document.querySelector('.dropzone').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt})); }");
    await evaluate('addImages(true)');
    await cdp.waitFor("document.querySelectorAll('.file-row').length === 2", 'two dropped files');
    await clickText('Compress Images');
    await cdp.waitFor("document.querySelector('#auth-gate-title')", 'verified account gate');
    await setInput('#gate-email', email);
    await setInput('#gate-password', password);
    await click('[role="dialog"] form button[type="submit"]');
    await cdp.waitFor("document.querySelector('.ic-inline-error') && document.querySelector('.result-hero')", 'resume with valid and corrupt files', 30000);
    await clickText('Retry failed images');
    await cdp.waitFor("document.querySelector('.ic-inline-error') && document.querySelector('.result-hero')", 'retry failed file');
    await click('[aria-label="Remove peak.webp"]');
    assert.ok(await evaluate("document.querySelector('[aria-label=\"Download alpine.webp\"]') !== null"),
      'removing the failed image keeps the successful download');
    assert.deepEqual(await evaluate('(' + checkStagedConversion.toString() + ')()'),
      [201, 'webp', 'notes.txt', 200, 'image/avif', true, 1, 404]);
    await click('[aria-label="Remove all images"]');
    const oversizedStatus = await evaluate("(async () => { const body = new FormData(); body.append('files',new Blob([new Uint8Array(1100000)],{type:'image/png'}),'large.png'); return (await fetch('/api/image/upload',{method:'POST',body,headers:{'X-CSRF-Token':document.cookie.match(/northstar_csrf=([^;]+)/)[1]}})).status; })()");
    assert.equal(oversizedStatus, 413);
    const addFiles = async (files, selector = '#image-workspace input[type=file]') => {
      const { root } = await cdp.send('DOM.getDocument');
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
      await cdp.send('DOM.setFileInputFiles', { nodeId, files });
    };
    const source = path.join(dist, 'alpine-field.webp');
    const second = path.join(folder, 'second.webp');
    await fs.copyFile(source, second);
    await addFiles([source, second]);
    await cdp.waitFor("document.querySelectorAll('.file-row').length === 2", 'browse images');
    await addFiles([source], '.ic-replace input');
    await clickText('AVIF');
    await clickText('Compress Images');
    await clickText('Cancel');
    await cdp.waitFor("!document.querySelector('.progress')", 'cancelled queue');
    await clickText('Reset settings');
    await clickText('Compress Images');
    await cdp.waitFor("document.querySelector('.result-hero')", 'backend results', 30000);
    await clickText('Compare Before & After');
    await cdp.waitFor("document.querySelector('.ic-side-grid img:last-child')", 'decoded comparisons');
    await clickText('100%');
    await click('[aria-label="Zoom in"]');
    await click('[aria-label="Zoom out"]');
    await clickText('Split Slider');
    await setInput('#ic-wipe-range', '71');
    await cdp.waitFor("document.querySelector('label[for=ic-wipe-range]').textContent.includes('71')", 'comparison range');
    await clickText('Fit');
    await clickText('Side-by-Side');
    await clickText('Close');
    await evaluate("const nameField = document.querySelector('.ic-rename input'); nameField.focus(); nameField.value='renamed.webp'; nameField.dispatchEvent(new FocusEvent('focusout',{bubbles:true})); nameField.blur()");
    const downloadLabels = await evaluate("Array.from(document.querySelectorAll('.file-actions button'), b => b.getAttribute('aria-label'))");
    assert.ok(downloadLabels.includes('Download renamed.webp'), JSON.stringify(downloadLabels));
    await cdp.send('Browser.setDownloadBehavior', { behavior:'allow', downloadPath:folder });
    await click('[aria-label="Download renamed.webp"]');
    await clickText('Download ZIP');
    const zipPath = path.join(folder, 'northstar_images.zip');
    for (let i = 0; i < 100; i++) {
      if (await fs.stat(zipPath).catch(() => null)) break;
      await sleep(100);
    }
    const zip = await require('jszip').loadAsync(await fs.readFile(zipPath));
    assert.deepEqual(await zip.file('renamed.webp').async('nodebuffer'), await fs.readFile(path.join(folder, 'renamed.webp')));
    await clickText('Compress more images');
    assert.equal(await evaluate("document.querySelectorAll('.file-row').length"), 0);
    console.log('PASS mobile navigation, settings, upload, account gate, compression, compare, rename, individual and ZIP download, cleanup');
  } finally {
    cdp?.ws.close();
    chrome.kill();
    server.closeAllConnections();
    server.close();
    await fs.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 }).catch(() => {});
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
