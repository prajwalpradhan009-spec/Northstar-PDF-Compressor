import { useEffect, useRef } from 'react';
import { NorthStarMark } from './FileAssembly';

const NEUTRAL_MOTION = {
  starX: 0,
  starY: 0,
  starRotation: 0,
  starScale: 1,
  ringOneX: 0,
  ringOneY: 0,
  ringOneRotation: 0,
  ringTwoX: 0,
  ringTwoY: 0,
  ringTwoRotation: 0,
  dotOneX: 0,
  dotOneY: 0,
  dotTwoX: 0,
  dotTwoY: 0,
  dotThreeX: 0,
  dotThreeY: 0,
  glow: 0,
};

export default function AuthIllustration({ interactionRef }) {
  const starRef = useRef(null);
  const ringOneRef = useRef(null);
  const ringTwoRef = useRef(null);
  const dotOneRef = useRef(null);
  const dotTwoRef = useRef(null);
  const dotThreeRef = useRef(null);
  const glowRef = useRef(null);

  useEffect(() => {
    const panel = interactionRef.current;
    const star = starRef.current;
    const ringOne = ringOneRef.current;
    const ringTwo = ringTwoRef.current;
    const dotOne = dotOneRef.current;
    const dotTwo = dotTwoRef.current;
    const dotThree = dotThreeRef.current;
    const glow = glowRef.current;
    if (!panel || !star || !ringOne || !ringTwo || !dotOne || !dotTwo || !dotThree || !glow) {
      return undefined;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const canTrack = () => !reducedMotion.matches && finePointer.matches;
    let current = { ...NEUTRAL_MOTION };
    let target = { ...NEUTRAL_MOTION };
    let frame = 0;

    const applyMotion = () => {
      star.style.setProperty('--auth-x', `${current.starX}px`);
      star.style.setProperty('--auth-y', `${current.starY}px`);
      star.style.setProperty('--auth-rotation', `${current.starRotation}deg`);
      star.style.setProperty('--auth-scale', current.starScale);
      ringOne.style.setProperty('--auth-x', `${current.ringOneX}px`);
      ringOne.style.setProperty('--auth-y', `${current.ringOneY}px`);
      ringOne.style.setProperty('--auth-rotation', `${current.ringOneRotation}deg`);
      ringTwo.style.setProperty('--auth-x', `${current.ringTwoX}px`);
      ringTwo.style.setProperty('--auth-y', `${current.ringTwoY}px`);
      ringTwo.style.setProperty('--auth-rotation', `${current.ringTwoRotation}deg`);
      dotOne.style.setProperty('--auth-dot-x', `${current.dotOneX}px`);
      dotOne.style.setProperty('--auth-dot-y', `${current.dotOneY}px`);
      dotTwo.style.setProperty('--auth-dot-x', `${current.dotTwoX}px`);
      dotTwo.style.setProperty('--auth-dot-y', `${current.dotTwoY}px`);
      dotThree.style.setProperty('--auth-dot-x', `${current.dotThreeX}px`);
      dotThree.style.setProperty('--auth-dot-y', `${current.dotThreeY}px`);
      glow.style.setProperty('--auth-glow-opacity', current.glow);
    };

    const animate = () => {
      frame = 0;
      if (!canTrack()) {
        current = { ...NEUTRAL_MOTION };
        target = { ...NEUTRAL_MOTION };
        applyMotion();
        return;
      }

      let moving = false;
      Object.keys(current).forEach((key) => {
        const difference = target[key] - current[key];
        if (Math.abs(difference) > 0.05) {
          current[key] += difference * 0.18;
          moving = true;
        } else {
          current[key] = target[key];
        }
      });
      applyMotion();
      if (moving) frame = window.requestAnimationFrame(animate);
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(animate);
    };

    const resetMotion = () => {
      target = { ...NEUTRAL_MOTION };
      if (canTrack()) {
        schedule();
        return;
      }
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      current = { ...NEUTRAL_MOTION };
      applyMotion();
    };

    const onPointerMove = (event) => {
      if (!canTrack()) {
        resetMotion();
        return;
      }

      const bounds = panel.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;

      const x = Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width) * 2 - 1));
      const y = Math.max(-1, Math.min(1, ((event.clientY - bounds.top) / bounds.height) * 2 - 1));
      const directionLength = Math.max(1, Math.hypot(x, y));
      const starBounds = star.getBoundingClientRect();
      const overStar = event.clientX >= starBounds.left
        && event.clientX <= starBounds.right
        && event.clientY >= starBounds.top
        && event.clientY <= starBounds.bottom;

      target = {
        starX: (x * 13) / directionLength,
        starY: (y * 13) / directionLength,
        starRotation: x * 12,
        starScale: overStar ? 1.06 : 1,
        ringOneX: -x * 7,
        ringOneY: -y * 6,
        ringOneRotation: x * 8,
        ringTwoX: x * 6,
        ringTwoY: y * 7,
        ringTwoRotation: -x * 9,
        dotOneX: x * 3,
        dotOneY: y * 2,
        dotTwoX: -x * 2,
        dotTwoY: y * 3,
        dotThreeX: x * 2,
        dotThreeY: -y * 3,
        glow: overStar ? 0.62 : 0.16,
      };
      schedule();
    };

    const onPreferenceChange = () => {
      if (!canTrack()) resetMotion();
    };

    applyMotion();
    if (!canTrack()) return undefined;
    panel.addEventListener('pointermove', onPointerMove, { passive: true });
    panel.addEventListener('pointerleave', resetMotion);
    panel.addEventListener('pointercancel', resetMotion);
    reducedMotion.addEventListener('change', onPreferenceChange);
    finePointer.addEventListener('change', onPreferenceChange);

    return () => {
      panel.removeEventListener('pointermove', onPointerMove);
      panel.removeEventListener('pointerleave', resetMotion);
      panel.removeEventListener('pointercancel', resetMotion);
      reducedMotion.removeEventListener('change', onPreferenceChange);
      finePointer.removeEventListener('change', onPreferenceChange);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [interactionRef]);

  return (
    <div className="auth-illustration-stage" aria-hidden="true">
      <div className="auth-orbit-scene">
        <div className="auth-orbit-position auth-orbit-position--one" ref={ringOneRef}>
          <span className="auth-orbit-ring auth-orbit-ring--one">
            <i className="auth-orbit-dot auth-orbit-dot--one" ref={dotOneRef} />
            <i className="auth-orbit-dot auth-orbit-dot--two" ref={dotTwoRef} />
          </span>
        </div>
        <div className="auth-orbit-position auth-orbit-position--two" ref={ringTwoRef}>
          <span className="auth-orbit-ring auth-orbit-ring--two">
            <i className="auth-orbit-dot auth-orbit-dot--three" ref={dotThreeRef} />
          </span>
        </div>
        <span className="auth-star-glow" ref={glowRef} />
        <span className="auth-orbit-star" ref={starRef}>
          <NorthStarMark />
        </span>
      </div>
    </div>
  );
}
