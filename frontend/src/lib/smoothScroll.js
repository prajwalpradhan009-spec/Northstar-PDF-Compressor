import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { desktopMotion } from './pointerMotion';

let scroll;
let wake;

export function navigateScroll(target) {
  if (scroll) {
    scroll.reset();
    scroll.resize();
    scroll.scrollTo(target || 0, { immediate: !target, force: true });
    wake();
  } else if (target) {
    target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  } else {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }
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
