import { z } from 'npm:zod@4';

import { assertStagingPaymentRuntime } from './staging-payment-runtime.ts';
export const environment = (): 'sandbox' | 'live' => assertStagingPaymentRuntime(Deno.env.get('SUPABASE_URL'), Deno.env.get('PAYPAL_ENV'));
export function required(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`missing_${name}`);
  return value;
}
export function origin() {
  environment();
  const url = new URL(required('OFFICIAL_WEB_ORIGIN'));
  if (url.origin !== 'https://nomadalingo-staging.pages.dev') throw new Error('staging_web_origin_required');
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.username || url.password || url.search || url.hash) {
    throw new Error('invalid_web_origin');
  }
  return url.origin;
}
export function assertPaymentsEnabled() {
  if (Deno.env.get('PAYMENTS_ENABLED') !== 'true') throw new Error('payments_not_enabled');
  if (environment() === 'live' && Deno.env.get('PAYPAL_LIVE_APPROVED') !== 'true') throw new Error('live_payments_not_approved');
}
const oauth = z.object({ access_token: z.string(), expires_in: z.number() });
let cached: { token: string; expires: number } | undefined;
const base = () => { environment(); return 'https://api-m.sandbox.paypal.com'; };
async function token() {
  environment();
  if (cached && cached.expires > Date.now()) return cached.token;
  const response = await fetch(`${base()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${required('PAYPAL_CLIENT_ID')}:${required('PAYPAL_CLIENT_SECRET')}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials', redirect: 'error', signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error('paypal_auth_unavailable');
  const data = oauth.parse(await response.json());
  cached = { token: data.access_token, expires: Date.now() + Math.max(0, data.expires_in - 60) * 1000 };
  return cached.token;
}
export async function paypal(path: string, method = 'GET', body?: unknown, requestId?: string): Promise<unknown> {
  if (!path.startsWith('/v1/') && !path.startsWith('/v2/')) throw new Error('invalid_paypal_path');
  const response = await fetch(`${base()}${path}`, {
    method, headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json',
      Prefer: 'return=representation', ...(requestId ? { 'PayPal-Request-Id': requestId } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(25_000),
  });
  // Never interpret a timeout or HTTP error as proof that no money moved.
  if (!response.ok) throw new Error(`paypal_http_${response.status}`);
  return response.status === 204 ? null : await response.json();
}
export const money = z.object({ currency_code: z.string(), value: z.string().regex(/^\d+(\.\d{1,2})?$/) });
export const links = z.array(z.object({ rel: z.string(), href: z.string().url() }));
export const orderSchema = z.object({
  id: z.string(), status: z.string(), links: links.optional(),
  purchase_units: z.array(z.object({
    custom_id: z.string().optional(), amount: money,
    payee: z.object({ merchant_id: z.string() }),
    payments: z.object({ captures: z.array(z.object({ id: z.string(), status: z.string(), amount: money })).optional() }).optional(),
  })),
});
export function minor(value: string) {
  // PayPal's own serialisation drops trailing zeroes ("30.0", "0", "30.00"),
  // so money must be read as a decimal, not as a fixed-width string. Anything
  // that is not a plain non-negative decimal of at most two places is refused.
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error('invalid_money');
  const result = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(result)) throw new Error('invalid_money');
  return result;
}
export function amount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('invalid_money');
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}`;
}
export function approvalUrl(value: unknown) {
  const result = z.object({ links }).parse(value);
  const link = result.links.find((item) => item.rel === 'approve' || item.rel === 'payer-action');
  if (!link) throw new Error('approval_link_missing');
  const url = new URL(link.href);
  const host = environment() === 'sandbox' ? 'www.sandbox.paypal.com' : 'www.paypal.com';
  if (url.protocol !== 'https:' || url.hostname !== host || url.username || url.password) throw new Error('invalid_approval_host');
  return url.href;
}
