import Reveal from './Reveal';
import { Link } from 'react-router-dom';
import { useId } from 'react';

export default function Footer() {
  const year = new Date().getFullYear();
  const glyphs = useId();
  const glow = useId();

  return (
    <footer className="footer" data-surface="black">
      <Reveal variant="wordmark-mask" className="footer-wordmark" aria-hidden="true">
        <svg data-pointer-area="" viewBox="0 0 1000 170" focusable="false">
          <defs>
            <text id={glyphs} x="0" y="153" textLength="1000" lengthAdjust="spacingAndGlyphs">NORTHSTAR</text>
            <clipPath id={glyphs + '-clip'}><use href={'#' + glyphs}/></clipPath>
            <radialGradient id={glow}>
              <stop offset="0" stopColor="white"/><stop offset=".35" stopColor="white"/>
              <stop offset=".72" stopColor="#ff895f" stopOpacity=".65"/><stop offset="1" stopColor="#ff531a" stopOpacity="0"/>
            </radialGradient>
          </defs>
          <use className="wordmark-ink" href={'#' + glyphs}/>
          <g clipPath={'url(#' + glyphs + '-clip)'}>
            <circle className="wordmark-light" r="185" fill={'url(#' + glow + ')'}/>
          </g>
        </svg>
      </Reveal>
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
