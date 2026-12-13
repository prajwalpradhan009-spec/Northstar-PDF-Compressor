import { useCallback, useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

function prefersReducedMotion() {
  if (typeof window === 'undefined') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isTouchDevice() {
  if (typeof window === 'undefined') return true;
  return window.matchMedia('(hover: none), (pointer: coarse)').matches;
}

/**
 * Cinematic, GPU-friendly GSAP ScrollTrigger choreography for Pro Studio,
 * Roadmap, Pricing, and Dashboard sections (800–1100ms reveals).
 */
export function useProScrollAnimations(containerRef, deps = []) {
  useEffect(() => {
    const root = containerRef?.current;
    if (!root || prefersReducedMotion()) return undefined;

    const ctx = gsap.context(() => {
      // Masked heading reveals
      const headings = root.querySelectorAll('[data-pro-reveal="heading"]');
      headings.forEach((el) => {
        gsap.fromTo(
          el,
          { y: 26, opacity: 0, clipPath: 'inset(0 0 100% 0)' },
          {
            y: 0,
            opacity: 1,
            clipPath: 'inset(0 0 0% 0)',
            duration: 0.9,
            ease: 'power3.out',
            clearProps: 'clipPath,transform',
            scrollTrigger: {
              trigger: el,
              start: 'top 90%',
              once: true,
            },
          },
        );
      });

      // Staggered Pro Studio cards
      const proGrids = root.querySelectorAll('[data-pro-grid]');
      proGrids.forEach((grid) => {
        const cards = grid.querySelectorAll('[data-pro-card]');
        if (!cards.length) return;
        gsap.fromTo(
          cards,
          { y: 28, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.85,
            stagger: 0.065,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: grid,
              start: 'top 88%',
              once: true,
            },
          },
        );
      });

      // Staggered Roadmap cards (deep midnight section)
      const roadmapGrids = root.querySelectorAll('[data-roadmap-grid]');
      roadmapGrids.forEach((grid) => {
        const cards = grid.querySelectorAll('[data-roadmap-card]');
        if (!cards.length) return;
        gsap.fromTo(
          cards,
          { y: 32, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.95,
            stagger: 0.06,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: grid,
              start: 'top 88%',
              once: true,
            },
          },
        );
      });

      // Smooth section transitions
      const sections = root.querySelectorAll('[data-pro-section]');
      sections.forEach((sec) => {
        gsap.fromTo(
          sec,
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.95,
            ease: 'power2.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: sec,
              start: 'top 90%',
              once: true,
            },
          },
        );
      });
    }, root);

    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Cursor-following spotlight, subtle 3D perspective tilt, and magnetic button
 * offset inside Pro Studio / Roadmap cards. Disabled on touchscreens & reduced motion.
 */
export function useCardPointerFx() {
  const rafRef = useRef(0);

  const onPointerMove = useCallback((event) => {
    if (prefersReducedMotion() || isTouchDevice()) return;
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
