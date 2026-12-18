import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { desktopMotion } from './pointerMotion';

const entranceTargets = [
  '#pdf-tools .display-type', '#image-tools .display-type', '.study-picture',
  '.resize-frame', '#about .display-type', '.feature-list article',
  '.engine-list > div', '#faq .display-type', '.ed-cta .display-type', '.cta-arrow',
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
        cover.to('.assembly-plane', { y: i => [6, -8, -23][i] }, 0);
      }
    }
    gsap.from('.pdf-folios i', {
      x: i => (i - 1) * 24, y: i => (2 - i) * 6, rotation: i => (i - 1) * 18, ease: 'none',
      scrollTrigger: { trigger: '.pdf-folios', start: 'top bottom', end: 'center 55%', scrub: .7 },
    });
    gsap.from('.sheet-plane', {
      xPercent: i => (i - 1) * 16, rotation: i => (i - 1) * 6, ease: 'none',
      scrollTrigger: { trigger: '#pdf-merger', start: 'top bottom', end: 'top 15%', scrub: .75 },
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
    cancelAnimationFrame(frame);
    root.removeEventListener('load', refresh, true);
    root.removeEventListener('focusin', revealFocus);
    animations.revert();
    stages.forEach(el => el.style.removeProperty('--panel-height'));
    root.classList.remove('is-stacking');
  };
}

export function configureHome(root) {
  if (navigator.connection?.saveData) return;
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
  return () => media.revert();
}
