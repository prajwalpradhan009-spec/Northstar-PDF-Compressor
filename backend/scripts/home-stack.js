// Run against a local NorthStar server serving the production frontend bundle.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { connect, getJson, sleep } = require('./browser-client');

async function checkTransitions() {
  const panels = [...document.querySelectorAll('.home-chapter'), document.querySelector('.footer')];
  const nav = document.querySelector('.studio-nav');
  const header = nav.offsetHeight;
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const surfaceAt = y => document.elementFromPoint(innerWidth / 2, y)?.closest('[data-surface]')?.dataset.surface;
  const scale = panel => new DOMMatrix(getComputedStyle(panel.querySelector('.chapter-stage > div')).transform).a;
  const boundaries = panels.map(panel => panel.getBoundingClientRect().top + scrollY);
  for (const indices of [panels.keys(), [...panels.keys()].reverse()]) {
    for (const i of indices) {
      const current = panels[i];
      const name = current.dataset.surface;
      if (i > 0) {
        const prev = panels[i - 1];
        window.scrollTo({ top: boundaries[i] - (innerHeight + header) / 2, behavior: 'instant' });
        await paint();
        check(surfaceAt(header + 12) === prev.dataset.surface, name + ' covers its predecessor');
        check(surfaceAt(innerHeight - 12) === name, name + ' visible below seam');
        check(Math.abs(scale(prev) - .97) < .005, name + ' midpoint scale ' + scale(prev));
        if (i < panels.length - 1) check(scale(current) === 1, name + ' incoming scale');
        check(nav.dataset.tone === prev.dataset.surface, name + ' midpoint nav tone');
      }
      window.scrollTo({ top: boundaries[i] - header, behavior: 'instant' });
      await paint();
      check(surfaceAt(header + 2) === name && surfaceAt(innerHeight - 2) === name, name + ' fills viewport');
      check(nav.dataset.tone === name, name + ' active nav tone ' + nav.dataset.tone);
      if (i > 0) check(Math.abs(scale(panels[i - 1]) - .94) < .001, name + ' final scale');
      for (const control of current.querySelectorAll('a, button, input, select')) {
        const r = control.getBoundingClientRect();
        const y = r.top + r.height / 2;
        if (y < header || y >= innerHeight) continue;
        check(control.contains(document.elementFromPoint(r.left + r.width / 2, y)), name + ' control covered: ' + control.outerHTML.slice(0, 100));
      }
    }
  }
}

// Trace a fixed-duration round trip on the production page. Frame intervals
// measure animation callback cadence on this host, not physical display FPS.
async function profileScroll(cdp) {
  const events = [];
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  const collect = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Tracing.dataCollected') events.push(...message.params.value);
    if (message.method === 'Tracing.tracingComplete') finish();
  };
  cdp.ws.addEventListener('message', collect);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  try {
    await cdp.send('Tracing.start', { categories: 'devtools.timeline,toplevel,benchmark', transferMode: 'ReportEvents' });
    const cadence = await cdp.eval(`new Promise(resolve => {
      const max = document.documentElement.scrollHeight - innerHeight;
      const intervals = [];
      let start, last;
      function step(now) {
        start ??= now;
        if (last !== undefined) intervals.push(now - last);
        last = now;
        const progress = Math.min(1, (now - start) / 4800);
        scrollTo({top: max * (1 - Math.abs(2 * progress - 1)), behavior: 'instant'});
        if (progress < 1) return requestAnimationFrame(step);
        intervals.sort((a, b) => a - b);
        resolve({ frames: intervals.length, medianMs: intervals[Math.floor(intervals.length / 2)],
          p95Ms: intervals[Math.floor(intervals.length * .95)], over33ms: intervals.filter(n => n > 33.4).length });
      }
      requestAnimationFrame(step);
    })`);
    await cdp.send('Tracing.end');
    await done;
    const main = events.find(e => e.name === 'thread_name' && e.args.name === 'CrRendererMain'
      && events.some(l => l.pid === e.pid && l.tid === e.tid && l.name === 'Layout'));
    const renderer = events.filter(e => e.pid === main?.pid && e.tid === main?.tid);
    const layouts = renderer.filter(e => e.name === 'Layout' && e.ph === 'X');
    console.log('4x CPU scroll trace', JSON.stringify({ ...cadence, layouts: layouts.length,
      layoutMs: Math.round(layouts.reduce((sum, e) => sum + e.dur, 0) / 1000),
      longTasks: renderer.filter(e => e.name === 'RunTask' && e.dur > 50000).length,
      droppedFrameEvents: events.filter(e => e.name === 'DroppedFrame').length }));
  } finally {
    cdp.ws.removeEventListener('message', collect);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
}

async function run() {
  const origin = process.argv[2] || 'http://localhost:5000';
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'northstar-stack-'));
  const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  let cdp;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    let port;
    for (let i = 0; i < 100 && !port; i++) {
      await sleep(100);
      port = await fs.readFile(portFile, 'utf8').then(text => text.split(/\s/)[0]).catch(() => '');
    }
    const pages = await getJson('http://127.0.0.1:' + port + '/json/list');
    cdp = await connect(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    const exceptions = [];
    cdp.ws.addEventListener('message', event => {
      const m = JSON.parse(event.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text);
    });
    await cdp.send('Runtime.enable');
    const viewport = (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor: 1 });
    const motion = value => cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    const click = selector => cdp.eval('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const aligned = id => cdp.waitFor('Math.abs(document.querySelector(' + JSON.stringify(id) + ').getBoundingClientRect().top - document.querySelector(".studio-nav").offsetHeight) < 2', id + ' aligned');
    await viewport(1366, 768);
    await cdp.send('Page.navigate', { url: origin });
    await cdp.waitFor("document.querySelector('.is-stacking')", 'stack');
    await cdp.eval('document.fonts.ready.then(() => true)');
    await sleep(700);
    if (process.argv.includes('--profile-only')) return await profileScroll(cdp);
    await cdp.eval('(' + checkTransitions.toString() + ')()');
    const hover = async selector => {
      const point = await cdp.eval(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: r.left + r.width * .7, y: r.top + r.height * .6 };
      })()`);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    };
    if (await cdp.eval("matchMedia('(hover: hover) and (pointer: fine)').matches")) {
      await hover('.hero-words .ed-action');
      await cdp.waitFor("new DOMMatrix(getComputedStyle(document.querySelector('.action-face')).transform).e > .2", 'magnetic button');
      await click('a[href="/#pdf-tools"]');
      await aligned('#pdf-tools');
      await hover('.pdf-tool-card');
      await cdp.waitFor("getComputedStyle(document.querySelector('.card-spotlight')).opacity > .9", 'card spotlight');
      await cdp.eval("document.querySelector('.footer').scrollIntoView({behavior:'instant'})");
      await sleep(900);
      await hover('.footer-wordmark svg');
      await cdp.waitFor("getComputedStyle(document.querySelector('.wordmark-light')).opacity > .9", 'wordmark illumination');
    }
    await click('a[href="/#about"]');
    await aligned('#about');
    await click('a[href="/#image-tools"]');
    await aligned('#image-tools');
    const divider = () => cdp.eval(`(() => {
      const rect = document.querySelector('.study-picture').getBoundingClientRect();
      return (document.querySelector('.study-divider').getBoundingClientRect().left - rect.left) / rect.width;
    })()`);
    assert.ok(Math.abs(await divider() - .52) < .01, 'scroll reveal settles at the selected split');
    await cdp.eval("document.querySelector('.study-picture input').focus()");
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'End', windowsVirtualKeyCode: 35 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'End', windowsVirtualKeyCode: 35 });
    assert.ok(await divider() > .99, 'comparison slider responds to keyboard');
    await click('#image-tools .ed-action');
    await cdp.waitFor("document.querySelector('.ic-page') && !document.querySelector('.home-chapter')", 'compressor route');
    await cdp.eval('history.back()');
    await aligned('#image-tools');
    await click('.studio-brand');
    await cdp.waitFor("scrollY === 0 && document.querySelector('.is-stacking')", 'home restored');
    for (const [w, h] of [[320, 690], [390, 844], [768, 1024], [1024, 500], [1024, 768], [1440, 900]]) {
      await viewport(w, h);
      await sleep(300);
      const overflow = await cdp.eval(`(() => {
        const width = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth <= width) return [];
        return [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > width + 1)
          .map(el => el.tagName + '.' + el.classList.value + ' ' + Math.round(el.getBoundingClientRect().right)).slice(0, 20);
      })()`);
      assert.deepEqual(overflow, [], 'overflow at ' + w + ': ' + overflow.join(', '));
      assert.equal(await cdp.eval("!!document.querySelector('.is-stacking')"), w > 900 && h >= 540, 'layout at ' + w);
    }
    await motion('reduce');
    await cdp.waitFor("!document.querySelector('.is-stacking') && !document.querySelector('.chapter-stage > div[style*=transform]')", 'reduced motion');
    await motion('no-preference');
    await cdp.waitFor("document.querySelector('.is-stacking')", 'restored motion');
    await viewport(390, 844);
    await click('.nav-toggle');
    await click('.studio-nav-links a[href="/#pdf-tools"]');
    await aligned('#pdf-tools');
    assert.equal(await cdp.eval("document.querySelector('.nav-toggle').getAttribute('aria-expanded')"), 'false');
    assert.deepEqual(exceptions, []);
    console.log('PASS all stack boundaries in both directions, scales, hit testing, navbar tones, route return, mobile anchors, six viewport sizes and reduced-motion switching');
  } finally {
    cdp?.ws.close();
    chrome.kill();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
