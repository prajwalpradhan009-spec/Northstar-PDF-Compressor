import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

const WORDMARK_LETTERS = 'NORTHSTAR'.split('');

export default function Footer() {
  const year = new Date().getFullYear();
  const mark = useRef(null);
  useEffect(() => {
    const element = mark.current;
    const observer = new IntersectionObserver(([entry]) => {
      element.classList.toggle('is-in', entry.isIntersecting);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <footer className="footer" data-surface="black">
      <div ref={mark} className="footer-wordmark" aria-hidden="true">
        {WORDMARK_LETTERS.map((letter, index) => (
          <span className="footer-wordmark-letter" style={{ '--order': index }} key={`${letter}-${index}`}>
            <span className="footer-letter-wave"><span className="footer-glyph">{letter}</span></span>
          </span>
        ))}
      </div>
      <div className="footer-inner">
        <div className="footer-brand">
          <img className="footer-logo" src="/logo-128.png" alt="" width="56" height="56" />
          <div><strong>NorthStar</strong><span className="footer-note">&copy; {year} NorthStar — PDF &amp; image tools.</span></div>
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
