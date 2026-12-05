import { router, type Href } from 'expo-router';

export function goBackOrReplace(fallback: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/**
 * A route to come back to after signing in. Only internal app paths are
 * accepted: an open redirect that leaves the app is a phishing surface, and a
 * payment reference lost to a sign-in detour is a support ticket.
 */
export function safeNext(value: string | string[] | undefined): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (!candidate) return null;
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.includes('://')
    || candidate.includes('\\') || /[\u0000-\u001f\u007f]/.test(candidate)
    || /^\/\(auth\)(?:[/?#]|$)/.test(candidate)) {
    return null;
  }
  return candidate;
}

/** `/(auth)` carrying the route the member was trying to reach. */
export function authHref(next?: string): Href {
  const safe = safeNext(next);
  return safe ? { pathname: '/(auth)', params: { next: safe } } : '/(auth)';
}

/** A validated internal path, or the fallback. Safe to hand to `router`. */
export function nextHref(next: string | null | undefined, fallback: Href): Href {
  return (safeNext(next ?? undefined) ?? fallback) as Href;
}
