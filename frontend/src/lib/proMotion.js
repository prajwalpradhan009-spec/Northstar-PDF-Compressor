import { useCallback, useLayoutEffect, useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { desktopMotion } from './pointerMotion';

export function useProScrollAnimations(containerRef, deps = []) {
  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root || navigator.connection?.saveData) return;
    const media = gsap.matchMedia();
    media.add({ motion: '(prefers-reduced-motion: no-preference)', desktop: desktopMotion }, ({ conditions }) => {
      if (!conditions.motion) return;
      gsap.registerPlugin(ScrollTrigger);
      const desktop = conditions.desktop && !navigator.maxTouchPoints;
      function enter(trigger, targets, vars) {
        gsap.from(targets, {
          ...vars, opacity: .65, duration: desktop ? .72 : .34, ease: 'power3.out',
          scrollTrigger: { trigger, start: 'top 98%', once: true },
          clearProps: 'transform,opacity',
        });
      }
      const heading = '[data-pro-reveal="heading"]';
      const grid = '[data-pro-grid], [data-roadmap-grid]';
      root.querySelectorAll(heading).forEach(el => enter(el, el, { x: desktop ? -18 : -6 }));
      root.querySelectorAll(grid).forEach(el => {
        const cards = el.querySelectorAll('[data-pro-card], [data-roadmap-card]');
        if (cards.length) enter(el, cards, { y: desktop ? 16 : 6, stagger: desktop ? .07 : .025 });
      });
      root.querySelectorAll('[data-pro-section]').forEach(el => {
        if (!el.querySelector(heading + ', ' + grid)) enter(el, el, {});
      });
      let live = true;
      document.fonts?.ready.then(() => { if (live) ScrollTrigger.refresh(); });
      return () => { live = false; };
    }, root);
    return () => media.revert();
  }, deps);
}

/**
 * Cursor-following spotlight, subtle 3D perspective tilt, and magnetic button
 * offset inside Pro Studio / Roadmap cards. Disabled on touchscreens & reduced motion.
 */
export function useCardPointerFx() {
  const rafRef = useRef(0);
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const onPointerMove = useCallback((event) => {
    if (!document.documentElement.classList.contains('pointer-motion') || event.pointerType === 'touch') return;
    const card = event.currentTarget;
    const clientX = event.clientX;
    const clientY = event.clientY;
    const target = event.target;

    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const px = x / rect.width - 0.5;
      const py = y / rect.height - 0.5;

      // Subtle tilt capped at ±2.8deg so text stays razor-sharp
      const rx = (-py * 5.6).toFixed(2);
      const ry = (px * 5.6).toFixed(2);

      card.style.setProperty('--mx', `${x.toFixed(1)}px`);
      card.style.setProperty('--my', `${y.toFixed(1)}px`);
      card.style.setProperty('--rx', `${rx}deg`);
      card.style.setProperty('--ry', `${ry}deg`);

      const magneticBtn = target?.closest?.('[data-magnetic]');
      if (magneticBtn) {
        const bRect = magneticBtn.getBoundingClientRect();
        const bx = ((clientX - (bRect.left + bRect.width / 2)) * 0.16).toFixed(1);
        const by = ((clientY - (bRect.top + bRect.height / 2)) * 0.22).toFixed(1);
        magneticBtn.style.setProperty('--bx', `${bx}px`);
        magneticBtn.style.setProperty('--by', `${by}px`);
      }
    });
  }, []);

  const onPointerLeave = useCallback((event) => {
    cancelAnimationFrame(rafRef.current);
    const card = event.currentTarget;
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
    const magnetics = card.querySelectorAll('[data-magnetic]');
    magnetics.forEach((btn) => {
      btn.style.setProperty('--bx', '0px');
      btn.style.setProperty('--by', '0px');
    });
  }, []);

  return { onPointerMove, onPointerLeave };
}
