import { NorthStarMark } from './FileAssembly';

export default function AuthIllustration() {
  return (
    <div className="auth-illustration-stage" aria-hidden="true">
      <div className="auth-orbit-scene">
        <div className="auth-orbit-position auth-orbit-position--one" data-travel="-7">
          <span className="auth-orbit-ring auth-orbit-ring--one">
            <i className="auth-orbit-dot auth-orbit-dot--one" />
            <i className="auth-orbit-dot auth-orbit-dot--two" />
          </span>
        </div>
        <div className="auth-orbit-position auth-orbit-position--two" data-travel="7">
          <span className="auth-orbit-ring auth-orbit-ring--two">
            <i className="auth-orbit-dot auth-orbit-dot--three" />
          </span>
        </div>
        <span className="auth-star-glow" />
        <span className="auth-orbit-star" data-travel="13" data-tilt="">
          <NorthStarMark />
        </span>
      </div>
    </div>
  );
}
