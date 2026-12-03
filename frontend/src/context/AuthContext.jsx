import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { auth as authApi, ApiError } from '../lib/api';

const AuthContext = createContext(null);

/**
 * Session state backed by an HttpOnly cookie.
 *
 * Probes `/api/auth/me` on mount to restore an active session across page
 * reloads and email-verification redirects. Never stores tokens in JS.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const signedIn = useRef(false);

  const refreshUser = useCallback(async (signal) => {
    try {
      const data = await authApi.me(signal);
      if (data?.user) {
        signedIn.current = true;
        setUser(data.user);
        return data.user;
      }
      setUser(null);
      return null;
    } catch (error) {
      if (error?.name === 'AbortError') return null;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setUser(null);
        return null;
      }
      setUser(null);
      return null;
    }
  }, []);

  const refreshUserStrict = useCallback(async () => {
    try {
      const data = await authApi.me();
      signedIn.current = Boolean(data.user);
      setUser(data.user || null);
      return data.user || null;
    } catch (error) {
      if (error.status === 401) {
        signedIn.current = false;
        setUser(null);
      }
      throw error;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    authApi
      .me(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data?.user) {
          signedIn.current = true;
          setUser(data.user);
        } else if (!signedIn.current) {
          setUser(null);
        }
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || signedIn.current) return;
        if (!(error instanceof ApiError && error.status === 401)) {
          console.warn('[auth] session probe failed:', error?.message);
        }
        setUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  const signin = useCallback(async (credentials) => {
    const data = await authApi.signin(credentials);
    signedIn.current = true;
    setUser(data.user);
    setLoading(false);
    return data;
  }, []);

  const signup = useCallback(async (payload) => authApi.signup(payload), []);

  const verifyEmail = useCallback(async (payload) => {
    const data = await authApi.verifyEmail(payload);
    if (data?.user) {
      setUser((curr) => (curr && curr.id === data.user.id ? data.user : curr));
    }
    return data;
  }, []);

  const resendVerification = useCallback(async (payload) => authApi.resendVerification(payload), []);

  const logout = useCallback(async () => {
    await authApi.logout();
    signedIn.current = false;
    setUser(null);
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const data = await authApi.updateProfile(payload);
    setUser(data.user);
    return data;
  }, []);

  const deleteAccount = useCallback(async (payload) => {
    const data = await authApi.deleteAccount(payload);
    signedIn.current = false;
    setUser(null);
    return data;
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      isVerified: Boolean(user?.emailVerified),
      signin,
      signup,
      verifyEmail,
      resendVerification,
      refreshUser,
      refreshUserStrict,
      logout,
      updateProfile,
      deleteAccount,
      setUser,
    }),
    [
      user,
      loading,
      signin,
      signup,
      verifyEmail,
      resendVerification,
      refreshUser,
      refreshUserStrict,
      logout,
      updateProfile,
      deleteAccount,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}
