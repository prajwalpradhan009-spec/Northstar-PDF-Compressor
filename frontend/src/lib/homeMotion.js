import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { desktopMotion } from './pointerMotion';

const entranceTargets = [
  '#pdf-tools .display-type', '#image-tools .display-type', '.study-picture',
  '.resize-board', '#image-resizer .display-type', '#about .display-type', '.feature-list article',
  '.ed-section .ed-copy', '.pdf-tool-card', '#security .display-type',
  '.engine-list > div', '#security .ed-lead', '.ed-cta .display-type', '.cta-arrow',
].join(',');

function enableStack(root) {
  root.classList.add('is-stacking');
  const stages = [...root.querySelectorAll('[data-overlap] > .chapter-stage')];
  const nav = document.querySelector('.studio-nav');
  const animations = gsap.context(() => {
    for (const stage of stages) {
      const incoming = stage.parentElement.nextElementSibling;
      const cover = gsap.timeline({
        defaults: { ease: 'none', duration: 1 },
        scrollTrigger: { trigger: incoming, start: 'top bottom', end: () => 'top ' + nav.offsetHeight, scrub: .7 },
      });
      cover.to(stage.querySelector('.assembly-figure, .document-stack'), { scale: .97 }, 0);
      if (stage.querySelector('.assembly-plane')) {
        cover.to('.assembly-plane', { y: i => [15, -8, -36][i] }, 0);
        cover.to('.assembly-parts', { rotation: -3, svgOrigin: '305 250' }, 0);
      }
    }
    gsap.from('.sheet-plane', {
      xPercent: i => (i - 1) * 108, yPercent: i => [15, -18, 9][i],
      z: i => [48, -80, 64][i], rotationY: i => (1-i) * 24, rotationX: -9,
      rotation: i => (i-1) * 12, ease: 'none',
      scrollTrigger: { trigger: '.document-stack', start: 'top bottom', end: 'center 48%', scrub: .65 },
    });
    gsap.from('.resize-frame', {
      scale: .82, z: -80, rotationY: -8, rotationX: 5, ease: 'none',
      scrollTrigger: { trigger: '.resize-board', start: 'top bottom', end: 'center 55%', scrub: .6 },
    });
  }, root);

  let live = true;
  let frame;
  function refresh() {
    if (live && !frame) frame = requestAnimationFrame(() => {
      frame = 0;
      ScrollTrigger.refresh();
    });
  }
  const size = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      if (stages.includes(target)) target.style.setProperty('--panel-height', contentRect.height + 'px');
    }
    refresh();
  });
  [root, nav, ...stages].forEach(el => size.observe(el));
  document.fonts?.ready.then(refresh);
  document.fonts?.addEventListener('loadingdone', refresh);
  root.addEventListener('load', refresh, true);

  function revealFocus(event) {
    const chapter = event.target.closest('[data-overlap]');
    if (!chapter || !event.target.matches(':focus-visible')) return;
    const rect = event.target.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (hit?.closest('.home-chapter') !== chapter) chapter.scrollIntoView({ behavior: 'instant' });
  }
  root.addEventListener('focusin', revealFocus);
  return () => {
    live = false;
    size.disconnect();
    document.fonts?.removeEventListener('loadingdone', refresh);
    cancelAnimationFrame(frame);
    root.removeEventListener('load', refresh, true);
    root.removeEventListener('focusin', revealFocus);
    animations.revert();
    stages.forEach(el => el.style.removeProperty('--panel-height'));
    root.classList.remove('is-stacking');
  };
}

export function configureHome(root) {
  // Request each section's display face shortly before it is typeset on screen.
  const typeObserver = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.classList.add('type-ready');
      typeObserver.unobserve(target);
    }
  }, { rootMargin: '45% 0px' });
  root.querySelectorAll('.home-chapter[id]').forEach(el => typeObserver.observe(el));
  if (navigator.connection?.saveData) return () => typeObserver.disconnect();
  const media = gsap.matchMedia();
  media.add({ motion: '(prefers-reduced-motion: no-preference)', desktop: desktopMotion }, ({ conditions }) => {
    if (!conditions.motion) return;
    const targets = [...root.querySelectorAll(entranceTargets)];
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting, boundingClientRect } of entries) {
        // Swiping past a whole section keeps its final state available on return.
        target.classList.toggle('at-rest', isIntersecting || boundingClientRect.bottom <= 0);
      }
    });
    targets.forEach(el => observer.observe(el));
    root.classList.add('motion-ready');
    let stop;
    if (conditions.desktop && !navigator.maxTouchPoints) {
      gsap.registerPlugin(ScrollTrigger);
      stop = enableStack(root);
    }
    return () => {
      stop?.();
      observer.disconnect();
      root.classList.remove('motion-ready');
      targets.forEach(el => el.classList.remove('at-rest'));
    };
  });
  return () => {
    typeObserver.disconnect();
    media.revert();
  };
}
