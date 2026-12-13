import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useToast } from '../context/ToastContext';
import { initials } from '../lib/format';
import {
  ArrowRight, ChevronDown, Crown, LayoutDashboard, LogOut, Menu,
  Settings, ShieldCheck, X,
} from './icons';

function FoldingLabel({ children }) {
  return (
    <span className="nav-fold">
      <span className="nav-fold__face nav-fold__face--original">{children}</span>
      <span className="nav-fold__face nav-fold__face--reveal" aria-hidden="true">{children}</span>
    </span>
  );
}

export default function Navbar() {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const { isPro, isAdmin } = useSubscription();
  const { success, error } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [homeSection, setHomeSection] = useState('');
  const activeSection = location.pathname === '/' ? homeSection
    : location.pathname.startsWith('/image-') ? '#image-tools'
    : location.pathname.startsWith('/pdf-') ? '#pdf-tools' : null;

  const [menuOpen, setMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
  }, []);

  const userDropdownRef = useRef(null);
  const navRef = useRef(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    const main = document.getElementById('main');
    const footer = document.querySelector('.footer');
    let band;
    let areas = [];
    let visible = new Set();
    let previousArea;
    function applyTone() {
      const area = areas.findLast(node => visible.has(node));
      if (area && area === previousArea) return;
      previousArea = area;
      const tone = area?.dataset.surface || 'white';
      if (nav.dataset.tone !== tone) nav.dataset.tone = tone;
      if (location.pathname === '/') {
        const links = { 'pdf-tools': '#pdf-tools', 'pdf-merger': '#pdf-tools', 'image-tools': '#image-tools',
          'image-resizer': '#image-tools', about: '#about', security: '#about' };
        setHomeSection(area?.matches('.home-chapter:first-child') ? '' : links[area?.id] ?? null);
      }
    }
    function observeSurfaces() {
      band?.disconnect();
      visible = new Set();
      areas = [...main.querySelectorAll('[data-surface]'), footer];
      const top = nav.offsetHeight;
      const bottom = Math.max(0, document.documentElement.clientHeight - top - 2);
      band = new IntersectionObserver((entries, source) => {
        if (source !== band) return;
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        applyTone();
      }, { rootMargin: `-${top}px 0px -${bottom}px 0px` });
      areas.forEach(node => band.observe(node));
    }
    const mounted = new MutationObserver(observeSurfaces);
    mounted.observe(main, { childList: true });
    const resized = new ResizeObserver(observeSurfaces);
    resized.observe(nav);
    let pendingResize;
    function onResize() {
      cancelAnimationFrame(pendingResize);
      pendingResize = requestAnimationFrame(observeSurfaces);
    }
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(pendingResize);
      band?.disconnect();
      mounted.disconnect();
      resized.disconnect();
    };
  }, [location.pathname]);

  // Close menus on route change
  useEffect(() => {
    setMenuOpen(false);
    setUserDropdownOpen(false);
  }, [location.pathname, location.hash]);

  // Dismiss dropdowns on outside click or Escape
  useEffect(() => {
    if (!menuOpen && !userDropdownOpen) return;
    const onPointerDown = (event) => {
      if (userDropdownRef.current && !userDropdownRef.current.contains(event.target)) {
        setUserDropdownOpen(false);
      }
      if (!navRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setUserDropdownOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, userDropdownOpen]);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      success('You have been signed out.');
      navigate('/');
    } catch (err) {
      error(err.message || 'Could not sign out. Please try again.');
    } finally {
      setLoggingOut(false);
      setUserDropdownOpen(false);
    }
  };

  return (
    <nav className="studio-nav" ref={navRef} aria-label="Main navigation">
      <div className="studio-width studio-nav-inner">
        <Link to="/" className="studio-brand" aria-label="NorthStar home">
          <img className="studio-logo" src="/compass-128.png" alt="" width="46" height="46" />NorthStar
        </Link>
        <div className={'studio-nav-links' + (menuOpen ? ' open' : '')} id="northstar-mobile-menu" onClick={() => setMenuOpen(false)}>
          <Link to="/" className={activeSection === '' ? 'active' : undefined} aria-current={activeSection === '' ? 'page' : undefined}><FoldingLabel>Home</FoldingLabel></Link>
          <Link to="/#pdf-tools" className={activeSection === '#pdf-tools' ? 'active' : undefined} aria-current={activeSection === '#pdf-tools' ? 'page' : undefined}><FoldingLabel>PDF tools</FoldingLabel></Link>
          <Link to="/#image-tools" className={activeSection === '#image-tools' ? 'active' : undefined} aria-current={activeSection === '#image-tools' ? 'page' : undefined}><FoldingLabel>Image tools</FoldingLabel></Link>
          <Link to="/pro-tools" className={location.pathname === '/pro-tools' ? 'active' : undefined}><FoldingLabel>Pro Studio</FoldingLabel></Link>
          <Link to="/pricing" className={location.pathname === '/pricing' ? 'active' : undefined}><FoldingLabel>Pricing</FoldingLabel></Link>
          <Link to="/#about" className={activeSection === '#about' ? 'active' : undefined} aria-current={activeSection === '#about' ? 'page' : undefined}><FoldingLabel>About</FoldingLabel></Link>
        </div>
        {/* Right Actions */}
        <div className="nav-actions">
          {loading ? (
            <span className="spinner" aria-label="Checking session" />
          ) : isAuthenticated ? (
            <div className="user-pill" ref={userDropdownRef}>
              <button
                type="button"
                className="user-trigger"
                onClick={() => setUserDropdownOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={userDropdownOpen}
              >
                <span className="avatar" aria-hidden="true">
                  {initials(user?.name)}
                </span>
                <span className="user-name">{user?.name}</span>
                <ChevronDown style={{ width: 13, height: 13 }} />
              </button>

              {userDropdownOpen && (
                <div className="dropdown" role="menu">
                  <div className="dropdown-head">
                    <div className="row-between" style={{ gap: 8 }}>
                      <p className="dropdown-name">{user?.name}</p>
                      <span className={`ns-plan-badge ${isPro ? 'ns-plan-badge--pro' : 'ns-plan-badge--free'}`}>
                        {isPro ? <><Crown size={10} /> Pro</> : 'Free'}
                      </span>
                    </div>
                    <p className="dropdown-email">{user?.email}</p>
                  </div>
                  <Link to="/dashboard" className="dropdown-item" role="menuitem">
                    <LayoutDashboard style={{ width: 16, height: 16 }} />
                    <FoldingLabel>Dashboard</FoldingLabel>
                  </Link>
                  <Link to="/pricing" className="dropdown-item" role="menuitem">
                    <Crown style={{ width: 16, height: 16 }} />
                    <FoldingLabel>{isPro ? 'Pro Plan' : 'Upgrade to Pro'}</FoldingLabel>
                  </Link>
                  {isAdmin && (
                    <Link to="/admin/subscriptions" className="dropdown-item" role="menuitem">
                      <ShieldCheck style={{ width: 16, height: 16 }} />
                      <FoldingLabel>Admin Console</FoldingLabel>
                    </Link>
                  )}
                  <Link to="/account" className="dropdown-item" role="menuitem">
                    <Settings style={{ width: 16, height: 16 }} />
                    <FoldingLabel>Account</FoldingLabel>
                  </Link>
                  <button
                    type="button"
                    className="dropdown-item dropdown-item--danger"
                    onClick={handleLogout}
                    disabled={loggingOut}
                    role="menuitem"
                  >
                    <LogOut style={{ width: 16, height: 16 }} />
                    <FoldingLabel>{loggingOut ? 'Signing out…' : 'Logout'}</FoldingLabel>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="auth-buttons">
              <Link to="/signin" className="nav-btn-signin">
                <FoldingLabel>Sign in</FoldingLabel>
              </Link>
              <Link to="/signup" className="nav-btn-signup">
                <FoldingLabel>Get started</FoldingLabel>
                <ArrowRight className="nav-signup-arrow" size={14} aria-hidden="true" />
              </Link>
            </div>
          )}

          {/* Mobile hamburger */}
          <button
            type="button"
            className="nav-toggle"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="northstar-mobile-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </nav>
  );
}
