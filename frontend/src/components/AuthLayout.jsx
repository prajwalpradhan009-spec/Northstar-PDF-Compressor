import { useRef } from 'react';
import AuthIllustration from './AuthIllustration';

export default function AuthLayout({ lines, surface, children }) {
  const posterRef = useRef(null);

  return (
    <div className="auth-spread auth-spread--illustrated">
      <aside
        ref={posterRef}
        className="auth-poster auth-poster--interactive"
        data-surface={surface}
        aria-label={lines.join(' ')}
      >
        <div className="auth-poster-content auth-poster-content--interactive">
          <AuthIllustration interactionRef={posterRef} />
          <div className="auth-poster-heading">
            <p className="display-type" aria-hidden="true">
              {lines.map((line, index) => (
                <span className="auth-heading-mask" key={`${line}-${index}`}>
                  <span>{line}</span>
                </span>
              ))}
            </p>
          </div>
        </div>
      </aside>
      <div className="auth-form-panel">{children}</div>
    </div>
  );
}
