import { Link } from 'react-router-dom';

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="row" style={{ gap: 10 }}>
          <img className="footer-logo" src="/logo-128.png" alt="" width="56" height="56" />
          <span className="footer-note">
            &copy; {year} NorthStar — PDF &amp; image tools.
          </span>
        </div>

        <nav className="footer-links" aria-label="Footer">
          <Link className="footer-link" to="/pdf-merge">PDF Merger</Link>
          <Link className="footer-link" to="/image-compress">Image Compressor</Link>
          <Link className="footer-link" to="/help">Help</Link>
          <Link className="footer-link" to="/privacy">Privacy</Link>
          <Link className="footer-link" to="/terms">Terms</Link>
          <Link className="footer-link" to="/#faq">FAQ</Link>
          <Link className="footer-link" to="/signin">Sign In</Link>
        </nav>
      </div>
    </footer>
  );
}
