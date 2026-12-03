import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const desktop = '(min-width: 901px) and (min-height: 540px) and (prefers-reduced-motion: no-preference)';

function addStack(root, footer) {
  const chapters = [...root.querySelectorAll('.home-chapter')];
  const stages = chapters.map(chapter => chapter.firstElementChild);
  const nav = document.querySelector('.studio-nav');
  root.classList.add('is-stacking');

  function measure() {
    const header = nav.offsetHeight;
    root.style.setProperty('--cover-distance', (window.innerHeight - header) + 'px');
    // A tall chapter scrolls to its bottom before it sticks, including at text zoom.
    for (const stage of stages) {
      stage.style.setProperty('--stage-top', Math.min(header, window.innerHeight - stage.offsetHeight) + 'px');
    }
  }
  measure();
  ScrollTrigger.addEventListener('refreshInit', measure);

  const entry = trigger => ({
    trigger, start: 'top bottom', end: () => 'top ' + nav.offsetHeight + 'px', scrub: true,
  });

  chapters.forEach((chapter, index) => {
    gsap.set(chapter, { zIndex: index + 1 });
    gsap.to(stages[index].firstElementChild, {
      scale: .94, y: -16, opacity: .78, ease: 'none',
      scrollTrigger: entry(chapters[index + 1] || footer),
    });
  });

  const reveal = (id, selector, from) => {
    const chapter = root.querySelector(id);
    gsap.from(chapter.querySelectorAll(selector), {
      ease: 'power2.out', ...from, scrollTrigger: entry(chapter),
    });
  };
  reveal('#pdf-tools', '.pdf-folios i', { y: 36, rotation: -16, stagger: .12 });
  reveal('#image-tools', '.study-picture', { '--reveal': '0%', ease: 'none' });
  reveal('#image-resizer', '.resize-frame', { scale: .72 });
  reveal('#pdf-merger', '.stack-sheet', { y: i => (2 - i) * 44, rotation: 0, stagger: .1 });
  reveal('#about', '.feature-list article', { x: -60, stagger: .16 });
  reveal('#security', '.line-mask > span', { xPercent: -100, stagger: .15 });
  const cta = root.querySelector('.ed-cta');
  gsap.from(cta.querySelectorAll('.line-mask > span'), {
    yPercent: 100, rotation: 3, stagger: .15, ease: 'power2.out',
    scrollTrigger: entry(cta.closest('.home-chapter')),
  });

  // Keyboard navigation can land on a link in a chapter that is already covered.
  const revealFocus = event => {
    const chapter = event.target.closest('.home-chapter');
    if (!chapter || !event.target.matches(':focus-visible')) return;
    const rect = event.target.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (hit?.closest('.home-chapter') !== chapter) chapter.scrollIntoView({ behavior: 'instant' });
  };
  root.addEventListener('focusin', revealFocus);

  let active = true;
  let timer;
  const refresh = () => {
    if (!active) return;
    clearTimeout(timer);
    timer = setTimeout(() => ScrollTrigger.refresh(), 80);
  };
  const sizes = new ResizeObserver(refresh);
  [nav, ...stages, footer].forEach(el => sizes.observe(el));
  root.addEventListener('load', refresh, true);
  document.fonts?.ready.then(refresh);
  document.fonts?.addEventListener('loadingdone', refresh);

  return () => {
    active = false;
    clearTimeout(timer);
    sizes.disconnect();
    document.fonts?.removeEventListener('loadingdone', refresh);
    root.removeEventListener('load', refresh, true);
    root.removeEventListener('focusin', revealFocus);
    ScrollTrigger.removeEventListener('refreshInit', measure);
    root.classList.remove('is-stacking');
    root.style.removeProperty('--cover-distance');
    stages.forEach(stage => stage.style.removeProperty('--stage-top'));
  };
}

function addPointerMotion(root, footer) {
  const listeners = new AbortController();
  const options = { passive: true, signal: listeners.signal };
  const easeTo = (element, property) => gsap.quickTo(element, property, { duration: .32, ease: 'power3.out' });

  function follow(area, onMove, onLeave) {
    area.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch') return;
      const rect = area.getBoundingClientRect();
      onMove(event.clientX - rect.left, event.clientY - rect.top, rect);
    }, options);
    area.addEventListener('pointerleave', onLeave, options);
    area.addEventListener('pointercancel', onLeave, options);
  }

  function parallax(area, target, travel) {
    const xTo = easeTo(target, 'x');
    const yTo = easeTo(target, 'y');
    follow(area, (x, y, rect) => {
      xTo((x / rect.width - .5) * travel);
      yTo((y / rect.height - .5) * travel);
    }, () => { xTo(0); yTo(0); });
  }
  parallax(root.querySelector('.assembly-figure'), root.querySelector('.assembly-parts'), 18);
  parallax(root.querySelector('.resize-board'), root.querySelector('.resize-crop img'), 5);
  const documents = root.querySelector('.document-stack');
  parallax(documents, documents.firstElementChild, -20);
  parallax(documents, documents.lastElementChild, 20);
  root.querySelectorAll('.ed-action').forEach(link => parallax(link, link.firstElementChild, 9));

  root.querySelectorAll('.card-spotlight').forEach(light => {
    const xTo = easeTo(light, 'x');
    const yTo = easeTo(light, 'y');
    const opacityTo = easeTo(light, 'opacity');
    gsap.set(light, { xPercent: -50, yPercent: -50 });
    follow(light.parentElement, (x, y) => {
      xTo(x); yTo(y); opacityTo(1);
    }, () => opacityTo(0));
  });

  const mark = footer.querySelector('.footer-wordmark svg');
  const light = mark.querySelector('.wordmark-light');
  const xTo = easeTo(light, 'x');
  const yTo = easeTo(light, 'y');
  const opacityTo = easeTo(light, 'opacity');
  follow(mark, (x, y, rect) => {
    xTo(x * 1000 / rect.width); yTo(y * 170 / rect.height); opacityTo(1);
  }, () => opacityTo(0));
  return () => listeners.abort();
}

export function animateHome(root) {
  const media = gsap.matchMedia();
  const footer = document.querySelector('.footer');
  media.add(desktop, () => addStack(root, footer));
  media.add(desktop + ' and (hover: hover) and (pointer: fine)', () => addPointerMotion(root, footer));
  return () => media.revert();
}
