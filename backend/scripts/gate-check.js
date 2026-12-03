/** Verify public tool setup, protected processing, session restoration and logout in Chrome. */
const { spawn } = require('node:child_process');
const path = require('node:path');

const CHROME = process.env.CHROME_PATH
  || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = process.argv[2] || 'http://localhost:5173';
const PORT = Number(process.env.CDP_PORT || 9334);
const { connect, getJson, sleep } = require('./browser-client');

const failures = [];
const check = (name, pass, detail) => {
  console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!pass) failures.push(name);
};

const FILL = (email, password) => `  (() => {
    const set = (id, value) => {
      const el = document.getElementById(id);
      const proto = el instanceof HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set('auth-email', ${JSON.stringify(email)});
    set('auth-password', ${JSON.stringify(password)});
    return true;
  })()`;

/**
 * Remove the throwaway account so repeated runs do not litter the database.
 * Best effort — a failed cleanup must never fail the run.
 */
async function cleanup(email) {
  let mongoose = null;
  try {
    mongoose = require('mongoose');
    const config = require('../config/env');
    if (!config.mongo.uri) return;
    await mongoose.connect(config.mongo.uri, { serverSelectionTimeoutMS: 5000 });
    const db = mongoose.connection.db;
    const user = await db.collection('users').findOne({ email }, { projection: { _id: 1 } });
    if (!user) return;
    await db.collection('sessions').deleteMany({ userId: user._id });
    await db.collection('activities').deleteMany({ user: user._id });
    await db.collection('users').deleteOne({ _id: user._id });
    console.log(`  Throwaway account ${email} removed.`);
  } catch {
    /* ignore */
  } finally {
    if (mongoose) await mongoose.disconnect().catch(() => {});
  }
}

async function main() {
  const fs = require('node:fs/promises');
  const profile = await fs.mkdtemp(path.join(process.env.TEMP, 'northstar-gate-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--no-default-browser-check', '--window-size=1280,900',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });

  let cdp;
  const email = `gate_${Date.now()}@northstar.test`;
  const password = 'Passw0rd!2345';

  try {
    for (let i = 0; i < 40; i += 1) {
      try { await getJson(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(250); }
    }
    const targets = await getJson(`http://127.0.0.1:${PORT}/json/list`);
    cdp = await connect(targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl).webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    const consoleErrors = [];
    cdp.ws.addEventListener('message', (event) => {
      const m = JSON.parse(event.data);
      if (m.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      }
    });

    for (const pathname of ['/pdf-merger', '/image-compressor']) {
      await cdp.send('Page.navigate', { url: BASE + pathname });
      await cdp.waitFor("document.querySelector('.dropzone')", 'public upload preview');
      const endpoint = pathname === '/pdf-merger' ? '/api/pdf/merge' : '/api/image/compress';
      const status = await cdp.eval("fetch('" + endpoint + "', {method:'POST'}).then(r => r.status)");
      check('guest processing blocked for ' + pathname, status === 401);
    }
    /* ---- 2. branding assets --------------------------------------- */
    console.log('\n2. logo assets');
    const brand = await cdp.eval(`(async () => {
      const imgs = [...document.querySelectorAll('.studio-logo,.footer-logo')].map((i) => ({
        src: i.getAttribute('src'), w: i.naturalWidth, h: i.naturalHeight,
      }));
      const favicon = document.querySelector('link[rel="icon"]')?.getAttribute('href');
      const status = await fetch(favicon).then((r) => r.status);
      const logoStatus = await fetch('/logo-128.png').then((r) => r.status);
      return { imgs, favicon, faviconStatus: status, logoStatus, count: imgs.length };
    })()`);
    check('logo in navbar and footer', brand.count >= 2, `${brand.count} found`);
    check('logo actually decoded', brand.imgs.every((i) => i.w > 0 && i.h > 0), JSON.stringify(brand.imgs));
    check('favicon points at the new png', brand.favicon === '/favicon-64.png', brand.favicon);
    check('favicon + logo served', brand.faviconStatus === 200 && brand.logoStatus === 200,
      `favicon ${brand.faviconStatus}, logo ${brand.logoStatus}`);

    /* ---- 3. sign in through the real form ------------------------- */
    console.log('\n3. sign in through the form');
    
    const created = await cdp.eval(`(async () => {
      const r = await fetch('/api/auth/signup', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Gate Test', email: ${JSON.stringify(email)}, password: ${JSON.stringify(password)} }),
      });
      return r.status;
    })()`);
    check('test account created', created === 202, `HTTP ${created}`);

    await cdp.eval("document.querySelector('.nav-btn-signin').click()");
    await cdp.waitFor("document.getElementById('auth-password')", 'sign-in form');
    await cdp.eval(FILL(email, password));
    await cdp.eval("document.querySelector('form button[type=submit]').click()");
    await cdp.waitFor("document.querySelector('.user-trigger')", 'signed-in navigation');
    await cdp.eval("document.querySelector('a[href=\"/#image-tools\"]').click()");
    await cdp.waitFor("document.querySelector('a[href=\"/image-compress\"]')", 'tool link');
    await cdp.eval("document.querySelector('a[href=\"/image-compress\"]').click()");
    await cdp.waitFor("document.querySelector('.ic-page')", 'compressor');
    check('session survives client navigation', await cdp.eval("!!document.querySelector('.user-trigger')"));
    await cdp.send('Page.reload', { ignoreCache: true });
    await cdp.waitFor("document.querySelector('.user-trigger')", 'restored session');
    check('session restored after reload', await cdp.eval("fetch('/api/auth/me').then(r => r.status === 200)"));
    await cdp.eval("document.querySelector('.user-trigger').click()");
    await cdp.eval("document.querySelector('.dropdown-item--danger').click()");
    await cdp.waitFor("document.querySelector('.nav-btn-signin')", 'logout');
    check('logout revoked session', await cdp.eval("fetch('/api/auth/me').then(r => r.status === 401)"));
    check('no uncaught page exceptions', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

    console.log(`\n${failures.length ? `FAILED: ${failures.length} check(s): ${failures.join(', ')}` : 'ALL CHECKS PASSED'}`);
    process.exitCode = failures.length ? 1 : 0;
  } finally {
    try { cdp?.ws.close(); } catch { /* ignore */ }
    chrome.kill();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    await cleanup(email);
  }
}

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
