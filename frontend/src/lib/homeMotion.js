import { observeOnce } from './visibility';
import { desktopMotion } from './pointerMotion';

// Older browsers scrub paused Web Animations on the same native scroll range.
// Measure the two boundaries only when content or viewport dimensions change.
function scrubFallback(root, chapters) {
  const nav = document.querySelector('.studio-nav');
  const scenes = chapters.map(chapter => {
    const incoming = chapter.nextElementSibling;
    const paused = (node, frames) => {
      const animation = node.animate(frames, { duration: 1000, fill: 'both' });
      animation.pause();
      return animation;
    };
    const animations = [paused(chapter.querySelector('.chapter-stage > div'),
      [{ transform: 'scale(1)' }, { transform: 'scale(.97)' }])];
    incoming.querySelectorAll('.pdf-folios i').forEach((sheet, index) => {
      const start = { transform: 'translateY(20px) rotate(-3deg)' };
      animations.push(paused(sheet, [start, { ...start, offset: .08 + index * .08 }, { transform: 'none' }]));
    });
    return { incoming, animations, start: 0, duration: 1, time: -1 };
  });
  let frame = 0, dirty = true;
  function paint() {
    frame = 0;
    const y = window.scrollY;
    if (dirty) {
      const height = document.documentElement.clientHeight;
      const distance = Math.max(1, height - nav.offsetHeight);
      for (const scene of scenes) {
        scene.start = scene.incoming.getBoundingClientRect().top + y - height;
        scene.duration = distance;
      }
      dirty = false;
    }
    for (const scene of scenes) {
      const time = 1000 * Math.max(0, Math.min(1, (y - scene.start) / scene.duration));
      if (time === scene.time) continue;
      scene.time = time;
      scene.animations.forEach(animation => { animation.currentTime = time; });
    }
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(paint); }
  function measure() { dirty = true; schedule(); }
  const resize = new ResizeObserver(measure);
  root.querySelectorAll('.chapter-stage').forEach(stage => resize.observe(stage));
  resize.observe(nav);
  window.addEventListener('resize', measure);
  window.addEventListener('scroll', schedule, { passive: true });
  paint();
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    window.removeEventListener('resize', measure);
    window.removeEventListener('scroll', schedule);
    scenes.forEach(scene => scene.animations.forEach(animation => animation.cancel()));
  };
}

function enableStack(root) {
  const chapters = [...root.querySelectorAll('[data-overlap]')];

  root.classList.add('is-stacking');
  const sizes = new ResizeObserver(entries => {
    for (const entry of entries) entry.target.style.setProperty('--panel-height', entry.contentRect.height + 'px');
  });
  chapters.forEach(chapter => sizes.observe(chapter.firstElementChild));

  const native = CSS.supports('timeline-scope: --cover') && CSS.supports('animation-range: entry-crossing 0% entry-crossing 100%');
  root.classList.toggle('native-timelines', native);
  const stopFallback = native ? null : scrubFallback(root, chapters);

  function revealFocus(event) {
    const chapter = event.target.closest('[data-overlap]');
    if (!chapter || !event.target.matches(':focus-visible')) return;
    const rect = event.target.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (hit?.closest('.home-chapter') !== chapter) chapter.scrollIntoView({ behavior: 'instant' });
  }
  root.addEventListener('focusin', revealFocus);
  return () => {
    stopFallback?.();
    sizes.disconnect();
    chapters.forEach(chapter => chapter.firstElementChild.style.removeProperty('--panel-height'));
    root.removeEventListener('focusin', revealFocus);
    root.classList.remove('is-stacking', 'native-timelines');
  };
}

export function configureHome(root) {
  if (navigator.connection?.saveData) return;
  const desktop = matchMedia(desktopMotion);
  let stopStack;
  function configure() {
    stopStack?.();
    stopStack = desktop.matches && !navigator.maxTouchPoints ? enableStack(root) : null;
  }
  configure();
  desktop.addEventListener('change', configure);
  const cleanups = [...root.querySelectorAll('.ed-section')].map(section =>
    observeOnce(section, () => section.classList.add('entered')));
  root.classList.add('motion-ready');
  return () => {
    stopStack?.();
    cleanups.forEach(cancel => cancel());
    desktop.removeEventListener('change', configure);
    root.classList.remove('motion-ready');
  };
}
