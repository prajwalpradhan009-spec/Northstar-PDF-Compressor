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
  resendOwnVerification: () => request('/api/auth/me/resend-verification', { method: 'POST' }),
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
  outputUrl(key) { return buildUrl('/api/image/download/' + encodeURIComponent(key)); },
  async download(key) {
    const response = await fetch(this.outputUrl(key), { credentials: 'include' });
    if (!response.ok) throw new ApiError((await parse(response))?.error || 'Download failed.', { status: response.status });
    return response.blob();
  },
  compressWithProgress(form, signal, onProgress) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const xhr = new XMLHttpRequest();
      xhr.open('POST', buildUrl('/api/image/compress'));
      xhr.withCredentials = true;
      xhr.responseType = 'json';
      const csrf = readCsrfToken();
      if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(Math.round(100 * event.loaded / event.total));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300 && xhr.response?.results) resolve(xhr.response);
        else reject(new ApiError(xhr.response?.error || 'Processing interrupted. Please retry.', { status: xhr.status, code: xhr.response?.code, details: xhr.response?.details }));
      };
      xhr.onerror = () => reject(new ApiError('Connection lost. Please retry.'));
      xhr.onabort = () => reject(new DOMException('Cancelled', 'AbortError'));
      const abort = () => xhr.abort();
      signal.addEventListener('abort', abort, { once: true });
      xhr.onloadend = () => signal.removeEventListener('abort', abort);
      xhr.send(form);
    });
  },
  limits: (signal) => request('/api/image/limits', { signal }),
  upload: (formData, signal) => request('/api/image/upload', { method: 'POST', body: formData, signal }),
  compress: (payload, signal) => request('/api/image/compress', { method: 'POST', body: payload, signal }),
  convert: (payload, signal) => request('/api/image/convert', { method: 'POST', body: payload, signal }),
  cleanup: (keys) => request('/api/image/cleanup', { method: 'DELETE', body: keys ? { keys } : {} }),

  /** Stream a ZIP of every compressed image straight to a download. */
  compressAndZip: async (payload, signal) => {
    const csrf = readCsrfToken();
    const isForm = payload instanceof FormData;
    let response;
    try {
      response = await fetch(buildUrl('/api/image/compress/batch'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...(isForm ? {} : { 'Content-Type': 'application/json' }),
          ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        },
        body: isForm ? payload : JSON.stringify(payload),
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

/* ------------------------------------------------------------------ *
 * Pro PDF Tools
 * ------------------------------------------------------------------ */

async function postPdfBinary(path, formData, fallbackName, signal) {
  const csrf = readCsrfToken();
  let response;
  try {
    response = await fetch(buildUrl(path), {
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
    throw new ApiError(data?.error || `Request failed (${response.status}).`, {
      status: response.status,
      code: data?.code,
      details: data?.details,
    });
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const plain = /filename="([^"]+)"/i.exec(disposition);
  const name = encoded ? decodeURIComponent(encoded[1]) : plain ? plain[1] : fallbackName;

  return {
    blob: await response.blob(),
    name,
    originalBytes: Number(response.headers.get('X-Original-Bytes')) || null,
    outputBytes: Number(response.headers.get('X-Output-Bytes')) || null,
    pageCount: Number(response.headers.get('X-Page-Count')) || null,
  };
}

export const pdfPro = {
  compress: (formData, signal) => postPdfBinary('/api/pdf/compress', formData, 'optimized.pdf', signal),
  split: (formData, signal) => postPdfBinary('/api/pdf/split', formData, 'split.zip', signal),
  rotate: (formData, signal) => postPdfBinary('/api/pdf/rotate', formData, 'rotated.pdf', signal),
  extract: (formData, signal) => postPdfBinary('/api/pdf/extract', formData, 'extracted.pdf', signal),
  organize: (formData, signal) => postPdfBinary('/api/pdf/organize', formData, 'organized.pdf', signal),
};

export async function generateAi(tool, form, signal, onPhase) {
  const response = await fetch(buildUrl('/api/ai/' + tool), {
    method: 'POST', credentials: 'include', signal, body: form,
    headers: { Accept: 'application/x-ndjson', 'X-CSRF-Token': readCsrfToken() },
  });
  if (!response.ok) {
    const data = await parse(response);
    throw new ApiError(data?.error || 'Generation could not start.', { status: response.status, code: data?.code });
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) throw new ApiError('The connection closed before the result arrived. Please retry.');
      const lines = (pending + value).split('\n');
      pending = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.error) throw new ApiError(event.error, { status: event.status });
        if (event.result) return event;
        if (event.phase) onPhase(event.phase);
      }
    }
  } finally { reader.releaseLock(); }
}

/* ------------------------------------------------------------------ *
 * Subscription & Admin
 * ------------------------------------------------------------------ */

export const subscription = {
  catalog: (signal) => request('/api/subscription/catalog', { signal }),
  me: (signal) => request('/api/subscription/me', { signal }),
  checkoutIntent: (payload) => request('/api/subscription/checkout/intent', { method: 'POST', body: payload }),
};

export const admin = {
  users: (search = '', signal) => request(`/api/admin/users${search ? `?search=${encodeURIComponent(search)}` : ''}`, { signal }),
  history: (userId, signal) => request(`/api/admin/subscriptions/${encodeURIComponent(userId)}/history`, { signal }),
  grantPro: (userId, payload) => request(`/api/admin/subscriptions/${encodeURIComponent(userId)}/grant`, { method: 'POST', body: payload }),
  extendPro: (userId, payload) => request(`/api/admin/subscriptions/${encodeURIComponent(userId)}/extend`, { method: 'POST', body: payload }),
  setExpiry: (userId, payload) => request(`/api/admin/subscriptions/${encodeURIComponent(userId)}/expiry`, { method: 'PATCH', body: payload }),
  revokePro: (userId, payload) => request(`/api/admin/subscriptions/${encodeURIComponent(userId)}/revoke`, { method: 'POST', body: payload }),
  getConfig: (signal) => request('/api/admin/config', { signal }),
  updateConfig: (payload) => request('/api/admin/config', { method: 'PATCH', body: payload }),
};
