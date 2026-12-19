import gsap from 'gsap';

export const desktopMotion = '(min-width: 901px) and (min-height: 540px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';

// One demand-driven frame draws every layer in the current hit area. Geometry
// belongs to the stationary hit area, never to the child being translated.
function trackPointer() {
  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  let area, box, layers, tilted, light, moving = false;
  let x, y, targetX, targetY;

  function release() {
    if (!area) return;
    gsap.ticker.remove(draw);
    moving = false;
    window.removeEventListener('scroll', release);
    area.classList.remove('pointer-active');
    layers.forEach(node => node.style.removeProperty('translate'));
    tilted.forEach(node => node.style.removeProperty('rotate'));
    area = box = null;
  }

  function draw(time, delta) {
    if (!area.isConnected) return release();
    box ??= area.getBoundingClientRect();
    if (!box.width || !box.height) return release();
    x ??= light ? targetX : box.left + box.width / 2;
    y ??= light ? targetY : box.top + box.height / 2;
    const fraction = 1 - Math.pow(.89, Math.min(delta, 50) / (1000 / 60));
    x += (targetX - x) * fraction;
    y += (targetY - y) * fraction;
    const px = (x - box.left) / box.width;
    const py = (y - box.top) / box.height;
    const dx = Math.max(-1, Math.min(1, px * 2 - 1));
    const dy = Math.max(-1, Math.min(1, py * 2 - 1));
    for (const node of layers) {
      const travel = Number(node.dataset.travel);
      node.style.translate = dx * travel + 'px ' + dy * travel + 'px';
    }
    for (const node of tilted) node.style.rotate = [-dy, dx, 0, Math.hypot(dx, dy) * 3.5 + 'deg'].join(' ');
    if (light) {
      const svg = area instanceof SVGSVGElement;
      light.style.transform = 'translate(' + px * (svg ? 1000 : box.width) + 'px,' + py * (svg ? 170 : box.height) + 'px)';
    }
    if (Math.abs(targetX - x) + Math.abs(targetY - y) <= 0.15) {
      gsap.ticker.remove(draw);
      moving = false;
    }
  }

  function move(event) {
    if (event.buttons || event.pointerType === 'touch') return release();
    const hit = event.target.closest?.('[data-pointer-area]');
    if (hit !== area) {
      release();
      if (!hit) return;
      area = hit;
      layers = [...area.querySelectorAll('[data-travel]')];
      tilted = [...area.querySelectorAll('[data-tilt]')];
      light = area.querySelector('.card-spotlight, .wordmark-light');
      x = y = undefined;
      area.classList.add('pointer-active');
      window.addEventListener('scroll', release, options);
    }
    if (!area) return;
    targetX = event.clientX;
    targetY = event.clientY;
    if (!moving) {
      moving = true;
      gsap.ticker.add(draw);
    }
  }
  document.addEventListener('pointermove', move, options);
  document.addEventListener('pointerout', event => { if (!event.relatedTarget) release(); }, options);
  document.addEventListener('pointerdown', release, options);
  document.addEventListener('pointercancel', release, options);
  window.addEventListener('blur', release, options);
  window.addEventListener('resize', release, options);
  return () => { controller.abort(); release(); };
}

export function enablePointerMotion() {
  const media = matchMedia(desktopMotion);
  let stop;
  function configure() {
    stop?.();
    stop = media.matches && !navigator.maxTouchPoints && !navigator.connection?.saveData ? trackPointer() : null;
    document.documentElement.classList.toggle('pointer-motion', Boolean(stop));
  }
  configure();
  media.addEventListener('change', configure);
  return () => {
    stop?.();
    media.removeEventListener('change', configure);
    document.documentElement.classList.remove('pointer-motion');
  };
}
