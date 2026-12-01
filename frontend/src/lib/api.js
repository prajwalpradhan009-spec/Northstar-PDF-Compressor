/**
 * Thin fetch wrapper for the NorthStar API.
 *
 * The auth session lives in an HttpOnly cookie the browser attaches
 * automatically, and `northstar_csrf` is echoed as `X-CSRF-Token` on
 * state-changing requests.
 */

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, { status, details, code } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status ?? 0;
    this.details = details || null;
    this.code = code || null;
  }
}

function buildUrl(path) {
  return `${API_BASE}${path}`;
}

export function readCsrfToken() {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(/(?:^|;\s*)northstar_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

async function parse(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function request(path, { method = 'GET', body, signal, headers } = {}) {
  const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
  const csrf = isMutating ? readCsrfToken() : '';

  let response;
  try {
    response = await fetch(buildUrl(path), {
      method,
      credentials: 'include',
      headers: {
        ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        ...headers,
      },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Cannot reach the server. Check your connection and try again.');
  }

  const data = await parse(response);

  if (!response.ok) {
    throw new ApiError(data?.error || `Request failed (${response.status}).`, {
      status: response.status,
      details: data?.details,
      code: data?.code,
    });
  }
  return data;
}

/* ------------------------------------------------------------------ *
 * Auth
 * ------------------------------------------------------------------ */

export const auth = {
  me: (signal) => request('/api/auth/me', { signal }),
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload }),
  signin: (payload) => request('/api/auth/signin', { method: 'POST', body: payload }),
  verifyEmail: (payload) => request('/api/auth/verify-email', { method: 'POST', body: payload }),
  resendVerification: (payload) => request('/api/auth/resend-verification', { method: 'POST', body: payload }),
  forgotPassword: (payload) => request('/api/auth/forgot-password', { method: 'POST', body: payload }),
  verifyOtp: (payload) => request('/api/auth/verify-otp', { method: 'POST', body: payload }),
  resendOtp: (payload) => request('/api/auth/resend-otp', { method: 'POST', body: payload }),
  resetPassword: (payload) => request('/api/auth/reset-password', { method: 'POST', body: payload }),
  logout: (signal) => request('/api/auth/logout', { method: 'POST', signal }),
  logoutAll: () => request('/api/auth/logout-all', { method: 'POST' }),
  sessions: (signal) => request('/api/auth/sessions', { signal }),
  revokeSession: (id) => request(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deleteAccount: (payload) => request('/api/auth/account', { method: 'DELETE', body: payload }),
  updateProfile: (payload) => request('/api/auth/me', { method: 'PATCH', body: payload }),
  dashboard: (signal) => request('/api/dashboard', { signal }),
};

/* ------------------------------------------------------------------ *
 * PDF
 * ------------------------------------------------------------------ */

export const pdf = {
  inspect: (formData, signal) => request('/api/pdf/inspect', { method: 'POST', body: formData, signal }),
  merge: async (formData, signal) => {
    const csrf = readCsrfToken();
    let response;
    try {
      response = await fetch(buildUrl('/api/pdf/merge'), {
        method: 'POST',
        credentials: 'include',
        headers: csrf ? { 'X-CSRF-Token': csrf } : undefined,
        body: formData,
        signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      throw new ApiError('Cannot reach the server. Check your connection and try again.');
    }

    if (!response.ok) {
      const data = await parse(response);
      throw new ApiError(data?.error || `Merge failed (${response.status}).`, {
        status: response.status,
        code: data?.code,
      });
    }

    const disposition = response.headers.get('Content-Disposition') || '';
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
    const plain = /filename="([^"]+)"/i.exec(disposition);
    const name = encoded ? decodeURIComponent(encoded[1]) : plain ? plain[1] : 'northstar_merged.pdf';

    return {
      blob: await response.blob(),
      name,
      pageCount: Number(response.headers.get('X-Page-Count')) || null,
      sourceCount: Number(response.headers.get('X-Source-Count')) || null,
    };
  },
};

/* ------------------------------------------------------------------ *
 * Images
 * ------------------------------------------------------------------ */

export const images = {
  limits: (signal) => request('/api/image/limits', { signal }),
  compress: (formData, signal) => request('/api/image/compress', { method: 'POST', body: formData, signal }),

  compressAndZip: async (formData, signal) => {
    const csrf = readCsrfToken();
    let response;
    try {
      response = await fetch(buildUrl('/api/image/compress-and-zip'), {
        method: 'POST',
        credentials: 'include',
        headers: csrf ? { 'X-CSRF-Token': csrf } : undefined,
        body: formData,
        signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      throw new ApiError('Cannot reach the server. Check your connection and try again.');
    }

    if (!response.ok) {
      const data = await parse(response);
      throw new ApiError(data?.error || `Compression failed (${response.status}).`, {
        status: response.status,
        code: data?.code,
      });
    }

    const disposition = response.headers.get('Content-Disposition') || '';
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
    const plain = /filename="([^"]+)"/i.exec(disposition);
    const name = encoded ? decodeURIComponent(encoded[1]) : plain ? plain[1] : 'northstar_compressed_images.zip';

    return { blob: await response.blob(), name };
  },
};
