import { useEffect, useRef } from 'react';

/**
 * NORTHSTAR — Realistic Sky & Moving Cloud Background
 *
 * Layered, back to front:
 *   1. Sky gradient (day blue → white horizon, adapts to light/dark theme)
 *   2. Sun glow disc
 *   3. Distant hazy cloud band (bottom-horizon depth)
 *   4. Large slow billowing clouds (SVG morphing paths, parallax on scroll)
 *   5. Mid-layer fluffy clouds drifting at different speeds
 *   6. Foreground wispy cloud streaks
 *   7. Atmospheric particles / dust motes (subtle)
 *
 * All animations are transform/opacity only, GPU accelerated, pointer-events: none.
 */

/* ─── Cloud shape data ─────────────────────────────────────────────────────── */

// Large cumulus cloud definitions – path is the bumpy top silhouette
const BIG_CLOUDS = [
  {
    id: 'bc1',
    // drifts left→right slowly, starts off-left
    style: { top: '8%', left: '-30%', width: '56%' },
    dur: 90,
    delay: 0,
    dir: 1,
    path: 'M0,80 C20,55 50,38 90,42 C110,22 150,10 190,28 C220,8 265,0 300,20 C340,2 385,12 410,35 C440,20 475,28 490,52 C510,42 540,48 550,68 C560,80 10,80 0,80 Z',
  },
  {
    id: 'bc2',
    style: { top: '14%', left: '45%', width: '52%' },
    dur: 110,
    delay: -40,
    dir: -1,
    path: 'M0,70 C25,48 60,32 100,38 C128,16 170,6 210,24 C245,4 285,14 315,36 C348,18 390,22 415,46 C440,32 470,38 480,58 C490,70 10,70 0,70 Z',
  },
  {
    id: 'bc3',
    style: { top: '22%', left: '10%', width: '44%' },
    dur: 130,
    delay: -60,
    dir: 1,
    path: 'M0,60 C18,42 45,28 78,34 C100,14 138,6 170,22 C198,4 232,10 255,30 C278,14 310,18 328,40 C348,26 372,32 380,50 C388,60 8,60 0,60 Z',
  },
];

// Medium puffier clouds
const MID_CLOUDS = [
  {
    id: 'mc1',
    style: { top: '30%', left: '-20%', width: '38%' },
    dur: 70,
    delay: -15,
    dir: 1,
    path: 'M0,50 C15,34 38,22 65,26 C82,10 112,4 135,18 C156,2 185,8 200,24 C218,10 240,16 248,34 C256,46 8,50 0,50 Z',
  },
  {
    id: 'mc2',
    style: { top: '36%', left: '55%', width: '34%' },
    dur: 85,
    delay: -30,
    dir: -1,
    path: 'M0,46 C14,30 36,20 60,24 C76,8 105,2 128,16 C148,0 174,6 188,22 C204,8 226,14 234,32 C242,44 8,46 0,46 Z',
  },
  {
    id: 'mc3',
    style: { top: '20%', left: '68%', width: '30%' },
    dur: 100,
    delay: -50,
    dir: 1,
    path: 'M0,40 C12,26 30,16 52,20 C66,6 90,0 110,12 C128,0 150,6 162,20 C176,8 196,12 202,28 C208,38 6,40 0,40 Z',
  },
];

// Wispy / cirrus streaks
const WISPS = [
  { id: 'w1', style: { top: '6%', left: '-10%', width: '50%', opacity: 0.55 }, dur: 55, delay: 0, dir: 1 },
  { id: 'w2', style: { top: '12%', left: '40%', width: '42%', opacity: 0.45 }, dur: 68, delay: -20, dir: -1 },
  { id: 'w3', style: { top: '4%', left: '20%', width: '36%', opacity: 0.38 }, dur: 80, delay: -38, dir: 1 },
];

// Dust motes / fine particles
const MOTES = [
  { x: 12, y: 60, dx: 55, dy: -100, dur: 28, delay: 0,  size: 2, peak: 0.4 },
  { x: 28, y: 75, dx: -40, dy: -120, dur: 34, delay: 4,  size: 1.5, peak: 0.35 },
  { x: 45, y: 50, dx: 65, dy: -90,  dur: 26, delay: 9,  size: 2, peak: 0.4 },
  { x: 60, y: 80, dx: -50, dy: -110, dur: 32, delay: 14, size: 1.5, peak: 0.3 },
  { x: 75, y: 65, dx: 45, dy: -95,  dur: 30, delay: 7,  size: 2, peak: 0.38 },
  { x: 88, y: 55, dx: -60, dy: -105, dur: 36, delay: 18, size: 1.5, peak: 0.32 },
  { x: 20, y: 40, dx: 70, dy: -130, dur: 24, delay: 2,  size: 2.5, peak: 0.45 },
  { x: 55, y: 30, dx: -35, dy: -115, dur: 38, delay: 22, size: 1.5, peak: 0.28 },
];

export default function CloudBackground() {
  const containerRef = useRef(null);

  useEffect(() => {
    let rafId = null;
    const container = containerRef.current;
    if (!container) return undefined;

    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        const scrollY = window.scrollY || window.pageYOffset || 0;
        const maxScroll = Math.max(
          (document.documentElement.scrollHeight || 1) - window.innerHeight,
          1,
        );
        const progress = Math.min(Math.max(scrollY / maxScroll, 0), 1);

        container.style.setProperty('--scroll-y', `${scrollY}px`);
        container.style.setProperty('--scroll-progress', progress.toFixed(4));
        // parallax offsets per cloud layer
        container.style.setProperty('--sc-big-x',  `${(scrollY * 0.06).toFixed(1)}px`);
        container.style.setProperty('--sc-big-y',  `${(scrollY * -0.1).toFixed(1)}px`);
        container.style.setProperty('--sc-mid-x',  `${(scrollY * -0.09).toFixed(1)}px`);
        container.style.setProperty('--sc-mid-y',  `${(scrollY * -0.14).toFixed(1)}px`);
        container.style.setProperty('--sc-wisp-y', `${(scrollY * -0.2).toFixed(1)}px`);
        container.style.setProperty('--sc-sun-y',  `${(scrollY * -0.05).toFixed(1)}px`);

        rafId = null;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div ref={containerRef} className="sky-bg" aria-hidden="true">

      {/* ── Layer 1: Sky gradient base ── */}
      <div className="sky-gradient" />

      {/* ── Layer 2: Sun glow disc ── */}
      <div className="sky-sun" />

      {/* ── Layer 3: Distant hazy horizon band ── */}
      <div className="sky-horizon" />

      {/* ── Layer 4: Large slow cumulus clouds ── */}
      <div className="sky-cloud-layer sky-cloud-layer--big">
        {BIG_CLOUDS.map((c) => (
          <div
            key={c.id}
            className="sky-cloud sky-cloud--big"
            style={{
              ...c.style,
              '--cloud-dur': `${c.dur}s`,
              '--cloud-delay': `${c.delay}s`,
              '--cloud-dir': c.dir,
            }}
          >
            <svg
              viewBox={`0 0 550 80`}
              preserveAspectRatio="none"
              className="sky-cloud-svg"
            >
              <defs>
                <filter id={`blur-${c.id}`} x="-10%" y="-40%" width="120%" height="180%">
                  <feGaussianBlur stdDeviation="6 5" />
                </filter>
                <linearGradient id={`grad-${c.id}`} x1="50%" y1="0%" x2="50%" y2="100%">
                  <stop offset="0%" stopColor="var(--cloud-top)" stopOpacity="1" />
                  <stop offset="100%" stopColor="var(--cloud-base)" stopOpacity="0.82" />
                </linearGradient>
              </defs>
              {/* Shadow / underside */}
              <path
                d={c.path}
                fill="var(--cloud-shadow)"
                transform="translate(0, 10)"
                filter={`url(#blur-${c.id})`}
                opacity="0.4"
              />
              {/* Main cloud body */}
              <path d={c.path} fill={`url(#grad-${c.id})`} />
            </svg>
          </div>
        ))}
      </div>

      {/* ── Layer 5: Mid-layer puffier clouds ── */}
      <div className="sky-cloud-layer sky-cloud-layer--mid">
        {MID_CLOUDS.map((c) => (
          <div
            key={c.id}
            className="sky-cloud sky-cloud--mid"
            style={{
              ...c.style,
              '--cloud-dur': `${c.dur}s`,
              '--cloud-delay': `${c.delay}s`,
              '--cloud-dir': c.dir,
            }}
          >
            <svg
              viewBox="0 0 400 50"
              preserveAspectRatio="none"
              className="sky-cloud-svg"
            >
              <defs>
                <filter id={`mblur-${c.id}`} x="-10%" y="-40%" width="120%" height="180%">
                  <feGaussianBlur stdDeviation="4 3" />
                </filter>
                <linearGradient id={`mgrad-${c.id}`} x1="50%" y1="0%" x2="50%" y2="100%">
                  <stop offset="0%" stopColor="var(--cloud-top)" stopOpacity="1" />
                  <stop offset="100%" stopColor="var(--cloud-base)" stopOpacity="0.78" />
                </linearGradient>
              </defs>
              <path
                d={c.path}
                fill="var(--cloud-shadow)"
                transform="translate(0, 7)"
                filter={`url(#mblur-${c.id})`}
                opacity="0.35"
              />
              <path d={c.path} fill={`url(#mgrad-${c.id})`} />
            </svg>
          </div>
        ))}
      </div>

      {/* ── Layer 6: Wispy / cirrus streaks ── */}
      <div className="sky-cloud-layer sky-cloud-layer--wisp">
        {WISPS.map((w) => (
          <div
            key={w.id}
            className="sky-cloud sky-cloud--wisp"
            style={{
              ...w.style,
              '--cloud-dur': `${w.dur}s`,
              '--cloud-delay': `${w.delay}s`,
              '--cloud-dir': w.dir,
            }}
          />
        ))}
      </div>

      {/* ── Layer 7: Dust motes ── */}
      <div className="sky-motes">
        {MOTES.map((m, i) => (
          <span
            key={i}
            className="sky-mote"
            style={{
              left: `${m.x}%`,
              top: `${m.y}%`,
              '--dx': `${m.dx}px`,
              '--dy': `${m.dy}px`,
              '--dur': `${m.dur}s`,
              '--delay': `${m.delay}s`,
              '--size': `${m.size}px`,
              '--peak': m.peak,
            }}
          />
        ))}
      </div>
    </div>
  );
}
