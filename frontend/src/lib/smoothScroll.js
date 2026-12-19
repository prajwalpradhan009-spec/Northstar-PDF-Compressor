import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { desktopMotion } from './pointerMotion';

let scroll;
let wake;

export function navigateScroll(target) {
  function align(immediate) {
    if (scroll) {
      scroll.reset();
      scroll.resize();
      scroll.scrollTo(target || 0, { immediate, force: true });
      wake();
    } else if (target) {
      target.scrollIntoView({ behavior: immediate ? 'instant' : 'smooth' });
    } else {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }
  align(!target || matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (!target) return;

  // Returning to a lazy route can typeset earlier chapters after Lenis has
  // measured the hash destination. Preserve the alignment until user input.
  const nav = document.querySelector('.studio-nav');
  const destination = () => target.getBoundingClientRect().top + window.scrollY - nav.offsetHeight;
  let top = destination();
  const sizes = new ResizeObserver(() => {
    const next = destination();
    if (Math.abs(next - top) > 1) align(true);
    top = next;
  });
  document.querySelectorAll('.home-chapter').forEach(node => sizes.observe(node));
  sizes.observe(nav);
  const input = new AbortController();
  function stop() {
    sizes.disconnect();
    input.abort();
  }
  for (const type of ['wheel', 'pointerdown', 'touchstart', 'keydown']) {
    window.addEventListener(type, stop, { signal: input.signal, passive: true });
  }
  return stop;
}

export function enableSmoothScroll() {
  if (navigator.connection?.saveData) return;
  const media = gsap.matchMedia();
  media.add(desktopMotion, () => {
    if (navigator.maxTouchPoints) return;
    gsap.registerPlugin(ScrollTrigger);
    const lenis = new Lenis({
      lerp: 0.08, autoRaf: false, syncTouch: false, allowNestedScroll: true,
      prevent: node => document.body.style.overflow === 'hidden' || node.matches?.('input, select, textarea, [role="dialog"]'),
    });
    scroll = lenis;
    let ticking = false;
    let elapsed = 0;
    function tick(time, delta) {
      if (document.body.style.overflow === 'hidden') lenis.reset();
      elapsed += Math.min(delta, 40);
      lenis.raf(elapsed);
      if (!lenis.isAnimating) {
        gsap.ticker.remove(tick);
        ticking = false;
      }
    }
    wake = () => {
      if (ticking) return;
      ticking = true;
      gsap.ticker.add(tick);
    };
    lenis.on('virtual-scroll', wake);
    lenis.on('scroll', ScrollTrigger.update);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      scroll = wake = undefined;
    };
  });
  return () => media.revert();
}
