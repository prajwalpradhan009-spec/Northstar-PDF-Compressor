import AuthIllustration from './AuthIllustration';

export default function AuthLayout({ lines, surface, children }) {
  return (
    <div className="auth-spread auth-spread--illustrated">
      <aside
        data-pointer-area=""
        className="auth-poster auth-poster--interactive"
        data-surface={surface}
        aria-label={lines.join(' ')}
      >
        <div className="auth-poster-content auth-poster-content--interactive">
          <AuthIllustration />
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
