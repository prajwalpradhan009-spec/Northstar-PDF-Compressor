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
  const scale = panel => {
    const artwork = panel.querySelector('.assembly-figure, .document-stack');
    return artwork ? new DOMMatrix(getComputedStyle(artwork).transform).a : 1;
  };
  const settle = panel => panel.hasAttribute('data-overlap')
    ? new Promise(resolve => setTimeout(resolve, 850)) : paint();
  const boundaries = panels.map(panel => panel.getBoundingClientRect().top + scrollY);
  for (const indices of [panels.keys(), [...panels.keys()].reverse()]) {
    for (const i of indices) {
      const current = panels[i];
      const name = current.dataset.surface;
      if (i > 0) {
        const prev = panels[i - 1];
        window.scrollTo({ top: boundaries[i] - (innerHeight + header) / 2, behavior: 'instant' });
        await settle(current.hasAttribute('data-overlap') ? current : prev);
        check(surfaceAt(header + 12) === prev.dataset.surface, name + ' covers its predecessor');
        check(surfaceAt(innerHeight - 12) === name, name + ' visible below seam');
        const expectedScale = prev.hasAttribute('data-overlap') ? .985 : 1;
        check(Math.abs(scale(prev) - expectedScale) < .003, name + ' midpoint scale ' + scale(prev));
        if (i < panels.length - 1) check(Math.abs(scale(current) - 1) < .001, name + ' incoming scale ' + scale(current));
        check(nav.dataset.tone === prev.dataset.surface, name + ' midpoint nav tone');
      }
      window.scrollTo({ top: boundaries[i] - header, behavior: 'instant' });
      if (i > 0) await settle(panels[i - 1]);
      else await paint();
      check(surfaceAt(header + 2) === name, name + ' visible under header');
      check(nav.dataset.tone === name, name + ' active nav tone ' + nav.dataset.tone);
      if (i > 0) {
        const prev = panels[i - 1];
        check(Math.abs(scale(prev) - (prev.hasAttribute('data-overlap') ? .97 : 1)) < .003, name + ' final scale');
      }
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
  const rate = process.argv.includes('--normal-cpu') ? 1 : 4;
  const wheel = process.argv.includes('--wheel-profile');
  const events = [];
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  const collect = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Tracing.dataCollected') events.push(...message.params.value);
    if (message.method === 'Tracing.tracingComplete') finish();
  };
  cdp.ws.addEventListener('message', collect);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  try {
    await cdp.send('Tracing.start', { categories: 'devtools.timeline,toplevel,benchmark', transferMode: 'ReportEvents' });
    const sampling = cdp.eval(`new Promise(resolve => {
      const max = document.documentElement.scrollHeight - innerHeight;
      const intervals = [];
      let longTasks = 0;
      const observer = new PerformanceObserver(list => { longTasks += list.getEntries().length; });
      observer.observe({ type: 'longtask' });
      let start, last;
      function step(now) {
        start ??= now;
        if (last !== undefined) intervals.push(now - last);
        last = now;
        const progress = Math.min(1, (now - start) / 4800);
        if (!${wheel}) scrollTo({top: max * (1 - Math.abs(2 * progress - 1)), behavior: 'instant'});
        if (${wheel} ? !window.wheelFinished : progress < 1) return requestAnimationFrame(step);
        intervals.sort((a, b) => a - b);
        longTasks += observer.takeRecords().length;
        observer.disconnect();
        resolve({ longTasks, frames: intervals.length, medianMs: intervals[Math.floor(intervals.length / 2)],
          p95Ms: intervals[Math.floor(intervals.length * .95)], over33ms: intervals.filter(n => n > 33.4).length });
      }
      requestAnimationFrame(step);
    })`);
    if (wheel) {
      const distance = await cdp.eval('document.documentElement.scrollHeight - innerHeight');
      for (const direction of [1, -1]) {
        for (let i = 0; i < 30; i++) {
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 35, y: 380,
            deltaX: 0, deltaY: direction * Math.ceil(distance / 30) });
          await sleep(44);
        }
        await cdp.waitFor(direction > 0 ? 'scrollY >= ' + (distance - 2) : 'scrollY <= 2', 'wheel sweep');
      }
      await cdp.eval('window.wheelFinished = true');
    }
    const cadence = await sampling;
    await cdp.send('Tracing.end');
    await done;
    const main = events.find(e => e.name === 'thread_name' && e.args.name === 'CrRendererMain'
      && events.some(l => l.pid === e.pid && l.tid === e.tid && l.name === 'FireAnimationFrame'));
    assert.ok(main, 'trace contains a renderer main thread');
    const renderer = events.filter(e => e.pid === main?.pid && e.tid === main?.tid);
    const layouts = renderer.filter(e => e.name === 'Layout' && e.ph === 'X');
    console.log(rate + 'x CPU ' + (wheel ? 'wheel' : 'scripted') + ' trace', JSON.stringify({ ...cadence, layouts: layouts.length,
      layoutMs: Math.round(layouts.reduce((sum, e) => sum + e.dur, 0) / 1000),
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
    await cdp.send('Page.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.initialShift = 0;
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.initialShift += entry.value;
      }).observe({type: 'layout-shift', buffered: true});` });
    cdp.ws.addEventListener('message', event => {
      const m = JSON.parse(event.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text);
    });
    await cdp.send('Runtime.enable');
    const viewport = (width, height, mobile = false) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, mobile, deviceScaleFactor: 1 });
    const motion = value => cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
    const click = selector => cdp.eval('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const aligned = id => cdp.waitFor('!document.documentElement.classList.contains("lenis-smooth") && Math.abs(document.querySelector(' + JSON.stringify(id) + ')?.getBoundingClientRect().top - document.querySelector(".studio-nav").offsetHeight) < 2', id + ' aligned');
    const mobileProfile = process.argv.includes('--mobile-profile');
    if (mobileProfile) await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await viewport(mobileProfile ? 390 : 1366, mobileProfile ? 844 : 768, mobileProfile);
    await cdp.send('Page.navigate', { url: origin });
    await cdp.waitFor(mobileProfile ? "document.querySelector('.ed-hero')" : "document.querySelector('.is-stacking')", 'homepage mode');
    await cdp.eval('document.fonts.ready.then(() => true)');
    await sleep(700);
    if (process.argv.includes('--profile-only') || process.argv.includes('--wheel-profile') || mobileProfile) {
      console.log('Initial load layout shift', await cdp.eval('window.initialShift'));
      return await profileScroll(cdp);
    }
    await cdp.eval('(' + checkTransitions.toString() + ')()');
    for (const deltaY of [24, 24, 24, 24]) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 30, y: 380, deltaX: 0, deltaY });
      await sleep(80);
    }
    await cdp.waitFor('scrollY >= 60', 'slow wheel scroll');
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 30, y: 380, deltaX: 0, deltaY: -640 });
    await cdp.waitFor('scrollY === 0', 'fast reverse scroll');
    const hover = async selector => {
      const point = await cdp.eval(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: r.left + r.width * .7, y: r.top + r.height * .6 };
      })()`);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    };
    if (await cdp.eval("matchMedia('(hover: hover) and (pointer: fine)').matches")) {
      await hover('.assembly-figure');
      await cdp.waitFor("parseFloat(getComputedStyle(document.querySelector('.assembly-plane [data-travel]')).translate) > .2", 'exploded document parallax');
      await hover('.hero-words .ed-action');
      assert.equal(await cdp.eval("getComputedStyle(document.querySelector('.action-face')).translate"), 'none', 'hero button stays still');
      await hover('.studio-nav-links a');
      await cdp.waitFor("getComputedStyle(document.querySelector('.studio-nav-links .nav-fold__face--reveal')).opacity > .9", 'navbar text fold');
      await click('a[href="/#pdf-tools"]');
      await aligned('#pdf-tools');
      await hover('.pdf-tool-card');
      await cdp.waitFor("getComputedStyle(document.querySelector('.card-spotlight')).opacity > .9", 'card spotlight');
      await cdp.eval("document.querySelector('.ed-cta').scrollIntoView({behavior:'instant'})");
      await sleep(400);
      await hover('.ed-cta .ed-action');
      await cdp.waitFor("parseFloat(getComputedStyle(document.querySelector('.ed-cta .action-face svg')).translate) > .2", 'magnetic CTA arrow');
      await cdp.eval("document.querySelector('.footer').scrollIntoView({behavior:'instant'})");
      await sleep(900);
      await hover('.footer-wordmark-letter:nth-child(4)');
      await cdp.waitFor("getComputedStyle(document.querySelector('.footer-wordmark-letter:nth-child(4)')).color === 'rgb(255, 83, 26)' && getComputedStyle(document.querySelector('.footer-wordmark-letter:nth-child(3)')).color === 'rgb(255, 255, 255)'", 'active and neighboring letters');
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
      await cdp.waitFor("getComputedStyle(document.querySelector('.footer-wordmark-letter:nth-child(4)')).color === 'rgb(133, 133, 133)'", 'wordmark restores gray');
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
    for (const [w, h] of [[1920, 1080], [1366, 768], [768, 1024], [430, 932], [390, 844], [360, 800], [800, 360], [320, 690]]) {
      const touch = w <= 800;
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: 5 });
      await viewport(w, h, touch);
      await sleep(300);
      const overflow = await cdp.eval(`(() => {
        const width = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth <= width) return [];
        return [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > width + 1)
          .map(el => el.tagName + '.' + el.classList.value + ' ' + Math.round(el.getBoundingClientRect().right)).slice(0, 20);
      })()`);
      assert.deepEqual(overflow, [], 'overflow at ' + w + ': ' + overflow.join(', '));
      assert.equal(await cdp.eval("!!document.querySelector('.is-stacking')"), !touch, 'layout at ' + w);
      assert.equal(await cdp.eval("document.documentElement.classList.contains('lenis')"), !touch, 'desktop smoothing mode at ' + w);
      // Compare the typeset line before its decorative entrance translation.
      const clipped = await cdp.eval("[...document.querySelectorAll('.line-mask')].filter(el => el.firstElementChild.offsetWidth > el.clientWidth + 2).map(el => el.textContent)");
      assert.deepEqual(clipped, [], 'masked headings fit at ' + w);
      console.log('PASS viewport ' + w + ' × ' + h + (touch ? ' (emulated touch)' : ' (desktop)'));
    }
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await viewport(1366, 768);
    await motion('reduce');
    await cdp.waitFor("!document.querySelector('.is-stacking, .motion-ready, .lenis') && !document.querySelector('.assembly-figure[style*=transform]')", 'reduced motion');
    await motion('no-preference');
    await cdp.waitFor("document.querySelector('.is-stacking')", 'restored motion');
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await viewport(390, 844, true);
    await click('.nav-toggle');
    await click('.studio-nav-links a[href="/#pdf-tools"]');
    await aligned('#pdf-tools');
    assert.equal(await cdp.eval("document.querySelector('.nav-toggle').getAttribute('aria-expanded')"), 'false');
    await cdp.send('Input.synthesizeScrollGesture', { x: 180, y: 620, yDistance: -535, speed: 400, gestureSourceType: 'touch' });
    const start = await cdp.eval('scrollY');
    await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:180,y:600}]});
    for (const y of [550, 510, 470, 420]) {
      await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:180,y}]});
      await sleep(25);
    }
    await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
    await cdp.waitFor('scrollY > ' + (start + 20), 'native touch scrolling');

    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await viewport(1366, 768);
    await cdp.waitFor("document.querySelector('.is-stacking')", 'desktop after rotation');
    const bindings = async () => {
      const listeners = {};
      for (const expression of ['document','window']) {
        const { result } = await cdp.send('Runtime.evaluate', { expression });
        const reply = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId });
        listeners[expression] = reply.listeners.map(l => l.type).sort();
        await cdp.send('Runtime.releaseObject', { objectId: result.objectId });
      }
      return listeners;
    };
    await cdp.eval("scrollTo({top:0, behavior:'instant'})");
    const waitForIdleMotion = () => cdp.waitFor("!document.getAnimations().some(a => a.playState === 'running' && a.timeline === document.timeline)", 'time-driven motion settles');
    await waitForIdleMotion();
    const initial = await bindings();
    const animationCount = await cdp.eval('document.getAnimations().length');
    for (let i = 0; i < 4; i++) {
      await click('#image-tools .ed-action');
      await cdp.waitFor("document.querySelector('.ic-workspace')", 'workspace mount');
      await click('.studio-brand');
      await cdp.waitFor("document.querySelector('.is-stacking')", 'return to homepage');
    }
    assert.deepEqual(await bindings(), initial, 'document/window listener counts after four route round trips');
    await waitForIdleMotion();
    assert.equal(await cdp.eval('document.getAnimations().length'), animationCount, 'animation count after four route round trips');
    assert.equal(await cdp.eval("document.getAnimations().filter(a => a.playState === 'running' && a.timeline === document.timeline).length"), 0, 'idle homepage has no time-driven animations');
    assert.deepEqual(exceptions, []);
    console.log('PASS all stack boundaries in both directions, scales, hit testing, navbar tones, route return, mobile anchors, touch scrolling, responsive layouts, reduced motion and listener cleanup');
  } catch (error) {
    if (cdp) console.error('Page state', await cdp.eval(`({
      route: location.pathname + location.hash, position: scrollY, width: innerWidth,
      anchorTop: location.hash && document.getElementById(location.hash.slice(1))?.getBoundingClientRect().top,
      navHeight: document.querySelector('.studio-nav').offsetHeight,
      mode: document.documentElement.className,
      hovered: [...document.querySelectorAll(':hover')].slice(-3).map(el => el.className),
      letters: [...document.querySelectorAll('.footer-wordmark-letter')].map(el => getComputedStyle(el).color)
    })`));
    throw error;
  } finally {
    cdp?.ws.close();
    chrome.kill();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
