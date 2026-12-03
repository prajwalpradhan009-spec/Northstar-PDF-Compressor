/**
 * Persist non-sensitive tool settings across auth redirects (Sign In / Sign Up /
 * Email Verification) in sessionStorage so users return to the exact tool state
 * they configured before authenticating. Never stores file contents or secrets.
 */

const PREFIX = 'northstar_tool_settings_v1:';
const RETURN_PATH_KEY = 'northstar_auth_return_path';

export function saveToolSettings(toolKey, settings) {
  try {
    sessionStorage.setItem(`${PREFIX}${toolKey}`, JSON.stringify(settings));
  } catch {
    // Ignore storage quota/privacy mode failures.
  }
}

export function loadToolSettings(toolKey) {
  try {
    const raw = sessionStorage.getItem(`${PREFIX}${toolKey}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearToolSettings(toolKey) {
  try {
    sessionStorage.removeItem(`${PREFIX}${toolKey}`);
  } catch {
    // ignore
  }
}

const VERIFY_TOOL_KEY = 'northstar_verification_tool';
const tools = new Set(['/image-compress', '/image-compressor', '/image-resize', '/pdf-merge', '/pdf-merger']);

export function saveReturnPath(path) {
  if (!path || typeof path !== 'string' || !path.startsWith('/')) return;
  try {
    sessionStorage.setItem(RETURN_PATH_KEY, path);
    const pathname = path.split('?')[0];
    if (tools.has(pathname)) {
      localStorage.setItem(VERIFY_TOOL_KEY, JSON.stringify({ pathname, expires: Date.now() + 86400000 }));
    }
  } catch {
    // ignore
  }
}

export function consumeReturnPath(fallback = '/dashboard') {
  try {
    const stored = sessionStorage.getItem(RETURN_PATH_KEY);
    if (stored && stored.startsWith('/')) {
      sessionStorage.removeItem(RETURN_PATH_KEY);
      return stored;
    }
  } catch {
    // ignore
  }
  return fallback;
}

export function peekReturnPath() {
  try {
    const stored = sessionStorage.getItem(RETURN_PATH_KEY);
    if (stored && stored.startsWith('/') && !stored.startsWith('//')) return stored;
    // A link opened from an email client starts a new tab without sessionStorage.
    const lastTool = JSON.parse(localStorage.getItem(VERIFY_TOOL_KEY));
    return lastTool?.expires > Date.now() && tools.has(lastTool.pathname) ? lastTool.pathname : null;
  } catch {
    return null;
  }
}
