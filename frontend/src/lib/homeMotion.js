import gsap from 'gsap';

// The latest pointer sample wins. Read one stable hit area per frame, then
// update only its decorative children. quickTo sleeps when interpolation ends.
function bindPointer(root, footer) {
  const bindings = new Map();
  const ease = (node, property) => gsap.quickTo(node, property, { duration: .24, ease: 'power3.out' });
  function layer(node, travel) {
    const x = ease(node, 'x'), y = ease(node, 'y');
    return (px, py) => { x(px * travel); y(py * travel); };
  }
  function parallax(area, ...layers) {
    bindings.set(area, (point, box) => {
      const x = point ? (point.clientX - box.left) / box.width - .5 : 0;
      const y = point ? (point.clientY - box.top) / box.height - .5 : 0;
      layers.forEach(move => move(x, y));
    });
  }
  parallax(root.querySelector('.assembly-figure'), layer(root.querySelector('.assembly-parts'), 24));
  parallax(root.querySelector('.resize-board'), layer(root.querySelector('.resize-frame'), 16));
  const stack = root.querySelector('.document-stack');
  parallax(stack, layer(stack.firstElementChild, -18), layer(stack.lastElementChild, 24));
  root.querySelectorAll('.ed-action').forEach(link => parallax(link, layer(link.firstElementChild, 12)));

  function spotlight(area, light, svg) {
    const x = ease(light, 'x'), y = ease(light, 'y'), alpha = ease(light, 'opacity');
    if (!svg) gsap.set(light, { xPercent: -50, yPercent: -50 });
    bindings.set(area, (point, box) => {
      if (point) {
        x((point.clientX - box.left) * (svg ? 1000 / box.width : 1));
        y((point.clientY - box.top) * (svg ? 170 / box.height : 1));
      }
      alpha(point ? 1 : 0);
    });
  }
  root.querySelectorAll('.card-spotlight').forEach(light => spotlight(light.parentElement, light));
  const mark = footer.querySelector('.footer-wordmark svg');
  spotlight(mark, mark.querySelector('.wordmark-light'), true);

  let active, sample, frame;
  const reset = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    bindings.get(active)?.(null);
    active = null;
  };
  function paint() {
    frame = 0;
    let area = sample.target;
    while (area && !bindings.has(area)) area = area.parentElement;
    const box = area?.getBoundingClientRect();
    if (active !== area) bindings.get(active)?.(null);
    active = area;
    if (box) bindings.get(area)(sample, box);
  }
  const move = event => {
    if (event.pointerType === 'touch' || event.buttons) return reset();
    sample = event;
    if (!frame) frame = requestAnimationFrame(paint);
  };
  const leave = event => { if (!event.relatedTarget) reset(); };
  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  document.addEventListener('pointermove', move, options);
  document.addEventListener('pointerout', leave, options);
  document.addEventListener('pointercancel', reset, options);
  window.addEventListener('blur', reset, options);
  return () => { controller.abort(); cancelAnimationFrame(frame); };
}

export function animateHome(root) {
  const chapters = [...root.querySelectorAll('[data-overlap]')];
  const footer = document.querySelector('.footer');
  let alive = true, stopPointer, fallback;
  const context = gsap.context(() => { stopPointer = bindPointer(root, footer); }, root);
  root.classList.add('is-stacking');
  const sizes = new ResizeObserver(entries => {
    for (const entry of entries) entry.target.style.setProperty('--panel-height', entry.contentRect.height + 'px');
  });
  chapters.forEach(chapter => sizes.observe(chapter.firstElementChild));

  // Native view timelines follow compositor scrolling. Older desktop engines
  // use the same two boundaries measured by ScrollTrigger.
  if (!(CSS.supports('timeline-scope: --cover') && CSS.supports('animation-range: cover 0% exit-crossing 0%'))) {
    import('gsap/ScrollTrigger').then(({ ScrollTrigger }) => {
      if (!alive) return;
      gsap.registerPlugin(ScrollTrigger);
      fallback = gsap.context(() => {
        for (const chapter of chapters) {
          const trigger = chapter.nextElementSibling;
          const tl = gsap.timeline({ scrollTrigger: { trigger, start: 'top bottom',
            end: () => 'top ' + document.querySelector('.studio-nav').offsetHeight + 'px', scrub: true } });
          tl.to(chapter.querySelector('.chapter-stage > div'), { scale: .97, opacity: .96, ease: 'none' });
          const documents = trigger.querySelectorAll('.pdf-folios i');
          if (documents.length) tl.from(documents, { y: 16, rotation: -3, stagger: .05 }, 0);
        }
      }, root);
      document.fonts.ready.then(() => { if (alive) ScrollTrigger.refresh(); });
    }).catch(() => root.classList.remove('is-stacking'));
  }

  function revealFocus(event) {
    const chapter = event.target.closest('[data-overlap]');
    if (!chapter || !event.target.matches(':focus-visible')) return;
    const rect = event.target.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (hit?.closest('.home-chapter') !== chapter) chapter.scrollIntoView({ behavior: 'instant' });
  }
  root.addEventListener('focusin', revealFocus);
  return () => {
    alive = false;
    stopPointer();
    context.revert();
    fallback?.revert();
    sizes.disconnect();
    chapters.forEach(chapter => chapter.firstElementChild.style.removeProperty('--panel-height'));
    root.removeEventListener('focusin', revealFocus);
    root.classList.remove('is-stacking');
  };
}
