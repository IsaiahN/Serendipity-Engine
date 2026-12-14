/**
 * Serendipity | StoryWeaver — Extension host permissions
 *
 * The Chrome extension declares only the known model providers as REQUIRED
 * host permissions. Custom (BYOK) endpoints are covered by an OPTIONAL
 * wildcard HTTPS permission that is requested at runtime, from a user gesture
 * (the Save button), via chrome.permissions.request().
 *
 * This keeps the required permission set small and reviewable while still
 * supporting any future OpenAI-compatible endpoint. Outside the extension
 * (the PWA) every function here is a no-op.
 */

/** True when running inside the Chrome extension with the permissions API. */
export function isExtensionContext() {
  return typeof chrome !== 'undefined' && !!chrome?.permissions?.request;
}

/**
 * Convert a URL into a match pattern for its origin.
 * Chrome match patterns ignore ports, so http://localhost:1234 maps to
 * http://localhost/* (which already covers every local port).
 */
export function originPattern(url) {
  try {
    const u = new URL(url);
    if (!u.hostname) return null;
    return `${u.protocol}//${u.hostname}/*`;
  } catch {
    return null;
  }
}

/**
 * Request host access for a URL, if the extension doesn't already have it.
 *
 * MUST be called synchronously from a user gesture (e.g. a click handler)
 * so Chrome shows the permission prompt. If the origin is already covered by
 * a required or previously granted permission, Chrome resolves silently.
 *
 * Resolves to true when access is available (or not needed), false when the
 * user declines.
 */
export function requestHostPermission(url) {
  if (!isExtensionContext() || !url) return Promise.resolve(true);
  const origin = originPattern(url);
  if (!origin) return Promise.resolve(true);

  // Local servers are covered by required host permissions, so this never
  // prompts for them; it just resolves true.
  try {
    return chrome.permissions.request({ origins: [origin] }).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}
