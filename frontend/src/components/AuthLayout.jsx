import { NorthStarMark } from './FileAssembly';

export default function AuthLayout({ lines, surface, children }) {
  return (
    <div className="auth-spread">
      <aside className="auth-poster" data-surface={surface} aria-label={lines.join(' ')}>
        <div className="poster-orbit" aria-hidden="true"><i/><i/><NorthStarMark/></div>
        <p className="display-type" aria-hidden="true">{lines.map(line => <span key={line}>{line}</span>)}</p>
      </aside>
      <div className="auth-form-panel">{children}</div>
    </div>
  );
}
