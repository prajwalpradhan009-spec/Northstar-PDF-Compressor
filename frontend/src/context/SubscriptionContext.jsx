import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { subscription as subApi } from '../lib/api';
import UpgradeModal from '../components/UpgradeModal';

const SubscriptionContext = createContext(null);

const DEFAULT_SUBSCRIPTION = {
  plan: 'FREE',
  status: 'FREE',
  isPro: false,
  source: 'NONE',
  isBetaGrant: false,
  isPaid: false,
  expiresAt: null,
  usage: { dailyProOpsUsed: 0, dailyProOpsLimit: 0 },
  limits: {
    pdfMaxFiles: 10,
    pdfMaxUploadMb: 25,
    pdfMaxPages: 250,
    imageMaxFiles: 5,
    imageMaxUploadMb: 10,
    imageMaxDimension: 4000,
    dailyProOps: 0,
  },
};

export function SubscriptionProvider({ children }) {
  const { user, isAuthenticated, setUser } = useAuth();
  const [catalog, setCatalog] = useState(null);
  const [subState, setSubState] = useState(null);
  const [history, setHistory] = useState([]);
  const [upgradeFeature, setUpgradeFeature] = useState(null);

  const loadCatalog = useCallback(async (signal) => {
    try {
      const data = await subApi.catalog(signal);
      if (data?.plans) setCatalog(data);
    } catch {
      // Non-fatal: fallback UI uses built-in defaults
    }
  }, []);

  const refreshSubscription = useCallback(async (signal) => {
    if (!isAuthenticated) {
      setSubState(null);
      setHistory([]);
      return null;
    }
    try {
      const data = await subApi.me(signal);
      if (data?.subscription) {
        setSubState(data.subscription);
        setHistory(data.history || []);
        setUser((prev) => (prev ? { ...prev, subscription: data.subscription } : prev));
        return data.subscription;
      }
      return null;
    } catch {
      return null;
    }
  }, [isAuthenticated, setUser]);

  useEffect(() => {
    const controller = new AbortController();
    loadCatalog(controller.signal);
    return () => controller.abort();
  }, [loadCatalog]);

  useEffect(() => {
    if (!isAuthenticated) {
      setSubState(null);
      setHistory([]);
      return undefined;
    }
    if (user?.subscription) {
      setSubState(user.subscription);
    }
    const controller = new AbortController();
    refreshSubscription(controller.signal);
    return () => controller.abort();
  }, [isAuthenticated, user?.id, refreshSubscription]);

  const subscription = subState || user?.subscription || DEFAULT_SUBSCRIPTION;
  const isPro = Boolean(subscription?.isPro && subscription?.status === 'PRO_ACTIVE');
  const isAdmin = user?.role === 'admin';

  const openUpgradeModal = useCallback((feature) => {
    setUpgradeFeature(feature || {
      name: 'NorthStar Pro',
      description: 'Unlock advanced PDF tools, bulk image compression, and priority processing.',
    });
  }, []);

  const closeUpgradeModal = useCallback(() => {
    setUpgradeFeature(null);
  }, []);

  const proFeatures = catalog?.plans?.PRO?.features || [];
  const freeFeatures = catalog?.plans?.FREE?.features || [];

  const canAccessFeature = useCallback((featureKey) => {
    const feat = proFeatures.find((f) => f.key === featureKey);
    if (!feat) return false;
    return isPro && Boolean(feat.implemented) && Boolean(feat.enabled);
  }, [isPro, proFeatures]);

  const value = useMemo(() => ({
    catalog,
    freeFeatures,
    proFeatures,
    subscription,
    history,
    isPro,
    isAdmin,
    canAccessFeature,
    openUpgradeModal,
    closeUpgradeModal,
    refreshSubscription,
    refreshCatalog: loadCatalog,
  }), [
    catalog,
    freeFeatures,
    proFeatures,
    subscription,
    history,
    isPro,
    isAdmin,
    canAccessFeature,
    openUpgradeModal,
    closeUpgradeModal,
    refreshSubscription,
    loadCatalog,
  ]);

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
      <UpgradeModal
        open={Boolean(upgradeFeature)}
        feature={upgradeFeature}
        subscription={subscription}
        onClose={closeUpgradeModal}
      />
    </SubscriptionContext.Provider>
  );
}

export function useSubscription() {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error('useSubscription must be used inside <SubscriptionProvider>.');
  return ctx;
}
