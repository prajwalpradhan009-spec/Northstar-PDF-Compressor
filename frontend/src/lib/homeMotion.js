import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function animateHome(root) {
  const media = gsap.matchMedia();
  media.add('(prefers-reduced-motion: no-preference) and (min-width: 801px)', () => {
    if ((navigator.hardwareConcurrency || 4) <= 2) return;
    const context = gsap.context(() => {
      const scrub = node => ({ trigger: node, start: 'top bottom', end: 'bottom top', scrub: true });
      for (const section of root.querySelectorAll('.ed-section')) {
        const lines = section.querySelectorAll('.line-mask > span');
        gsap.from(lines, {
          ...(section.id === 'pdf-tools' ? { xPercent: 22 } : { yPercent: 38 }),
          duration: .7, stagger: .09, ease: 'power3.out',
          scrollTrigger: { trigger: section, start: 'top 90%', toggleActions: 'play none none reverse' },
        });
      }
      gsap.from('.pdf-tool-card', { x: 42, rotation: 2, scrollTrigger: scrub('#pdf-tools') });
      gsap.fromTo('.study-picture img', {scale:1.1}, {scale:1, scrollTrigger:scrub('#image-tools')});
      gsap.from('.resize-board', {scale:.91, scrollTrigger:scrub('#image-resizer')});
      gsap.from('.resize-study output', {y:8, scrollTrigger:scrub('#image-resizer')});
      gsap.from('.sheet-1', {y:70, rotation:12, scrollTrigger:scrub('#pdf-merger')});
      gsap.from('.sheet-2', {y:140, rotation:18, scrollTrigger:scrub('#pdf-merger')});
      gsap.from('.feature-list article', {x:35, stagger:.1, scrollTrigger:{trigger:'.feature-list',start:'top 85%'}});
      gsap.from('.engine-list svg', {rotation:-25, scale:.7, stagger:.14, scrollTrigger:{trigger:'.engine-list', start:'top 85%'}});
      gsap.from('.cta-arrow', {xPercent:-15, rotation:-20, scrollTrigger:scrub('.ed-cta')});
    }, root);
    document.fonts.ready.then(() => { if (root.isConnected) ScrollTrigger.refresh(); });
    return () => context.revert();
  });
  media.add('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (min-width: 801px)', () => {
    let active, frame;
    const reset = () => {
      cancelAnimationFrame(frame);
      active?.style.removeProperty('--mx');
      active?.style.removeProperty('--my');
      active = null;
    };
    const move = event => {
      const node = event.target.closest('.ed-hero, .pdf-tool-card, .image-study, .resize-study, .document-stack, .feature-list article, .ed-cta .ed-action');
      if (node !== active) { reset(); active = node; }
      if (!node) return;
      const {clientX, clientY} = event;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = node.getBoundingClientRect();
        node.style.setProperty('--mx', ((clientX-r.left)/r.width-.5).toFixed(3));
        node.style.setProperty('--my', ((clientY-r.top)/r.height-.5).toFixed(3));
      });
    };
    root.addEventListener('pointermove',move);
    root.addEventListener('pointerleave',reset);
    return () => { reset(); root.removeEventListener('pointermove',move); root.removeEventListener('pointerleave',reset); };
  });
  return () => media.revert();
}
