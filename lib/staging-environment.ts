// Pure validation shared by the client and offline CI tests.
export const STAGING_BACKEND_URL = 'https://kaomvtrzmdzpbqjevaqq.supabase.co';
export function validateStagingBackend(url: string | undefined, key: string | undefined) {
  const valid = url === STAGING_BACKEND_URL && typeof key === 'string' && /^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key) && !key.includes('replace_with');
  return valid ? { url, key } : null;
}
export function isSandboxApproval(value: string) {
  try {
    const url = new URL(value);
    return url.origin === 'https://www.sandbox.paypal.com' && !url.username && !url.password;
  } catch { return false; }
}
