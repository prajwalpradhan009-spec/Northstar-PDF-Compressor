import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';

import CloudBackground from './components/CloudBackground';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ToastViewport from './components/ToastViewport';

import Home from './pages/Home';
import PdfMerger from './pages/PdfMerger';
import ImageCompressor from './pages/ImageCompressor';
import SignIn from './pages/SignIn';
import ForgotPassword from './pages/ForgotPassword';
import SignUp from './pages/SignUp';
import VerifyEmail from './pages/VerifyEmail';
import Dashboard from './pages/Dashboard';
import Account from './pages/Account';
import NotFound from './pages/NotFound';
import InfoPage from './pages/InfoPage';

/** Scroll to the top on navigation, but honour an in-page #hash link. */
function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return null;
}

export default function App() {
  return (
    <>
      <CloudBackground />
      <a className="skip-link" href="#main">Skip to main content</a>

      <ScrollManager />
      <Navbar />

      <main id="main">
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
          <Route path="/privacy" element={<InfoPage kind="privacy" />} />
          <Route path="/terms" element={<InfoPage kind="terms" />} />
          <Route path="/help" element={<InfoPage kind="help" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      <Footer />
      <ToastViewport />
    </>
  );
}
