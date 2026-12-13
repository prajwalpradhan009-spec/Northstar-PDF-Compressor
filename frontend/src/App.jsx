import { lazy, Suspense, useEffect, useLayoutEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';

import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ToastViewport from './components/ToastViewport';

import { enablePointerMotion } from './lib/pointerMotion';
const Home = lazy(() => import('./pages/Home'));
const PdfMerger = lazy(() => import('./pages/PdfMerger'));
const ImageCompressor = lazy(() => import('./pages/ImageCompressor'));
const SignIn = lazy(() => import('./pages/SignIn'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const SignUp = lazy(() => import('./pages/SignUp'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Account = lazy(() => import('./pages/Account'));
const Pricing = lazy(() => import('./pages/Pricing'));
const ProTools = lazy(() => import('./pages/ProTools'));
const AiTool = lazy(() => import('./pages/AiTool'));
const AdminSubscriptions = lazy(() => import('./pages/AdminSubscriptions'));
const NotFound = lazy(() => import('./pages/NotFound'));
const InfoPage = lazy(() => import('./pages/InfoPage'));

/** Scroll to the top on navigation, but honour an in-page #hash link. */
function ScrollManager() {
  const { pathname, hash, key } = useLocation();

  useLayoutEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname, hash, key]);

  return null;
}

export default function App() {
  const { pathname } = useLocation();
  useEffect(enablePointerMotion, [pathname]);
  return (
    <>
      <a className="skip-link" href="#main">Skip to main content</a>

      <Navbar />

      <main id="main" data-route={pathname}>
        <Suspense fallback={<p className="route-loading" role="status">Loading…</p>}>
          <ScrollManager />
          <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/pdf-merger" element={<PdfMerger />} />
          <Route path="/pdf-merge" element={<PdfMerger />} />
          <Route path="/image-compressor" element={<ImageCompressor />} />
          <Route path="/image-compress" element={<ImageCompressor />} />
          <Route path="/image-resize" element={<ImageCompressor resize />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/signup" element={<SignUp />} />
          <Route path="/sign-up" element={<SignUp />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ForgotPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/account" element={<Account />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/pro-tools" element={<ProTools />} />
          {['summarize', 'notes', 'mcq'].map(tool => (
            <Route key={tool} path={'/pro-tools/' + tool} element={<AiTool key={tool} tool={tool} />} />
          ))}
          <Route path="/admin/subscriptions" element={<AdminSubscriptions />} />
          <Route path="/privacy" element={<InfoPage kind="privacy" />} />
          <Route path="/terms" element={<InfoPage kind="terms" />} />
          <Route path="/help" element={<InfoPage kind="help" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </main>

      <Footer />
      <ToastViewport />
    </>
  );
}
