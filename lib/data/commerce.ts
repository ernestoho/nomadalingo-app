import { useEffect } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { supabase, isBackendConfigured, validatedBackendUrl, validatedBackendKey } from '@/lib/backend';
import { useAuth } from '@/lib/auth';
import { isSandboxApproval } from '@/lib/staging-environment';

export const commerceEnabled = isBackendConfigured && process.env.EXPO_PUBLIC_COMMERCE_ENABLED === 'true';
// Preview can be exercised before apex cutover, but never accept an arbitrary
// redirect origin from query parameters or local storage.
const configuredCommerceOrigin = process.env.EXPO_PUBLIC_COMMERCE_WEB_ORIGIN;
export const commerceWebOrigin = configuredCommerceOrigin === 'https://nomadalingo-staging.pages.dev'
  ? configuredCommerceOrigin : 'https://staging-commerce-not-configured.invalid';
export const isCommerceWebsite = Platform.OS === 'web' && typeof window !== 'undefined'
  && window.location.origin === commerceWebOrigin;
const uuid = z.string().uuid();
const checkout = z.object({ id: uuid, event_id: uuid, state: z.string(), amount_minor: z.number(), currency: z.string(),
  hold_expires_at: z.string(), created_at: z.string(), approval_url: z.string().nullable(),
  terms_es: z.string(), terms_en: z.string() });
export type Checkout = z.infer<typeof checkout>;
const membership = z.object({ id: uuid, status: z.string(), created_at: z.string(), cancellation_requested_at: z.string().nullable(),
  paypal_subscription_id: z.string().nullable(), paypal_order_id: z.string().nullable(), paypal_capture_id: z.string().nullable(),
  hold_expires_at: z.string().nullable(), approval_url: z.string().nullable() });
const period = z.object({ id: uuid, membership_id: uuid, starts_at: z.string(), ends_at: z.string(), reversed_at: z.string().nullable() });
const eventTerms = z.object({ event_id: uuid, amount_minor: z.number(), currency: z.string(), cancellation_es: z.string(), cancellation_en: z.string(), refund_cutoff_hours: z.number() });
const rule = z.object({ event_id: uuid, included: z.boolean(), public_booking_opens_at: z.string().nullable() });
const offer = z.object({ id: uuid, venue_id: uuid, benefit_es: z.string(), benefit_en: z.string(), requirements_es: z.string(), requirements_en: z.string(), location: z.string(), valid_until: z.string() });
const staffOffer = offer.extend({
  approving_contact: z.string(), written_approval: z.string(), valid_from: z.string().nullable(),
  limit_per_period: z.number(), published: z.boolean(), approved_by: uuid.nullable(),
});
export type StaffOffer = z.infer<typeof staffOffer>;
const staffRefund = z.object({
  id: uuid, checkout_id: uuid, amount_minor: z.number(), reason: z.string(), state: z.string(),
  created_at: z.string(), paypal_refund_id: z.string().nullable(),
});
export type StaffRefund = z.infer<typeof staffRefund>;
const staffSale = z.object({
  id: uuid, user_id: uuid.nullable(), event_id: uuid, state: z.string(), amount_minor: z.number(),
  currency: z.string(), refunded_minor: z.number(), created_at: z.string(),
  confirmed_at: z.string().nullable(), refund_cutoff_hours: z.number(),
  profile: z.object({ display_name: z.string().nullable() }).nullable().optional(),
});
export type StaffSale = z.infer<typeof staffSale>;
const staffStatus = z.object({ environment: z.enum(['sandbox', 'live']), purchases_enabled: z.boolean(), plan_approved: z.boolean() });
export type StaffCommerceStatus = z.infer<typeof staffStatus>;

/** New tables use explicit runtime schemas until hosted types can be regenerated
 * after the separately approved migration. The existing auth client owns JWTs. */
async function rest<T>(path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
  if (!isBackendConfigured) throw new Error('Staging backend is not configured');
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error('Sign in / Inicia sesión');
  const response = await fetch(`${validatedBackendUrl}/rest/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { apikey: validatedBackendKey ?? '', Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result: unknown = await response.json();
  if (!response.ok) {
    const message = z.object({ message: z.string() }).safeParse(result);
    throw new Error(message.success ? message.data.message : 'Could not load payment status / No se pudo cargar el estado');
  }
  return schema.parse(result);
}
export const commerceRpc = <T>(name: string, body: unknown, schema: z.ZodType<T>) => rest(`rpc/${name}`, schema, body);
const responseSchema = z.object({ reference: uuid, approvalUrl: z.string().url().nullable().optional(), state: z.string().optional(), status: z.string().optional() });
export async function paymentAction(
  service: 'paypal-checkout' | 'paypal-membership',
  body: Record<string, unknown>,
) {
  // Native clients can refresh verified membership status, but never initiate
  // or capture a payment. The website owns all purchasing and management.
  if (!isBackendConfigured) throw new Error('Staging backend is not configured');
  if (!isCommerceWebsite && !(service === 'paypal-membership' && body.action === 'status')) {
    throw new Error('Complete this action on nomadalingo.com / Completa esta acción en nomadalingo.com');
  }
  const { data, error } = await supabase.functions.invoke(service, { body });
  if (error) {
    const context = 'context' in error ? error.context : undefined;
    if (context instanceof Response) {
      const parsed = z.object({ error: z.string() }).safeParse(await context.json().catch(() => null));
      if (parsed.success) throw new Error(parsed.data.error);
    }
    throw error;
  }
  return responseSchema.parse(data);
}
export async function openApproval(url: string) {
  if (!isCommerceWebsite) throw new Error('Checkout is available on the website only');
  const parsed = new URL(url);
  if (!isSandboxApproval(url)) throw new Error('Invalid checkout URL');
  // Same-tab navigation survives popup blockers after the order-creation
  // request. Native never reaches PayPal directly; it opens our website first.
  window.location.assign(parsed.href);
}
/** Fixed first-party origin; no session tokens, emails or PayPal URLs cross over. */
export async function openCommerceWebsite(path: '/club-pass' | '/my-events' | `/event/${string}`) {
  if (!['/club-pass', '/my-events'].includes(path)
    && !(path.startsWith('/event/') && uuid.safeParse(path.slice('/event/'.length)).success)) {
    throw new Error('Invalid website destination');
  }
  if (!commerceEnabled || commerceWebOrigin.endsWith('.invalid')) throw new Error('Staging commerce website is not configured');
  await Linking.openURL(new URL(path, commerceWebOrigin).href);
}
export function useCommerceRefresh() {
  const client = useQueryClient();
  useEffect(() => {
    const refresh = () => {
      if (Platform.OS === 'web' && typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void client.invalidateQueries({ queryKey: ['commerce'] });
      void client.invalidateQueries({ queryKey: ['my-events'] });
      void client.invalidateQueries({ queryKey: ['event-seat'] });
    };
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', refresh);
    return () => {
      listener.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', refresh);
    };
  }, [client]);
}
export function useEventCommerce(eventId: string) {
  const { user } = useAuth();
  return useQuery({ queryKey: ['commerce', 'event', eventId, user?.id], enabled: Boolean(user && eventId),
    queryFn: async () => {
      const id = uuid.parse(eventId);
      const [terms, rules] = await Promise.all([
        rest(`payment_event_terms?event_id=eq.${id}&select=*`, z.array(eventTerms)),
        rest(`club_event_rules?event_id=eq.${id}&select=*`, z.array(rule)),
      ]);
      return { terms: terms[0] ?? null, rule: rules[0] ?? null };
    } });
}
export function useMyPayments() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['commerce', 'payments', user?.id], enabled: Boolean(user), refetchInterval: 15000,
    queryFn: () => rest(`payment_checkouts?user_id=eq.${uuid.parse(user?.id)}&select=*&order=created_at.desc&limit=100`, z.array(checkout)) });
}
export function useClubPass() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['commerce', 'membership', user?.id], enabled: Boolean(user), refetchInterval: 15000,
    queryFn: async () => {
      const memberships = await rest(`club_memberships?user_id=eq.${uuid.parse(user?.id)}&select=*&order=created_at.desc`, z.array(membership));
      const periods = await rest('club_paid_periods?select=*&order=ends_at.desc', z.array(period));
      const paid = periods.find((p) => !p.reversed_at && Date.parse(p.starts_at) <= Date.now() && Date.parse(p.ends_at) > Date.now());
      return { memberships, period: paid ?? null };
    } });
}
export function useClubOffers() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['commerce', 'offers', user?.id], enabled: Boolean(user),
    queryFn: () => commerceRpc('club_available_offers', {}, z.array(offer)) });
}
export function usePaymentMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: (input: { service: 'paypal-checkout' | 'paypal-membership'; body: Record<string, unknown> }) => paymentAction(input.service, input.body),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ['commerce'] }); await client.invalidateQueries({ queryKey: ['my-events'] }); } });
}

/**
 * Staff commerce reads. Nothing here decides anything: `staff_commerce_save`
 * enforces ownership, price locking and offer immutability on the server, and
 * these hooks only carry what the screen must show before someone presses.
 */
export function useStaffCommerceStatus() {
  return useQuery({ queryKey: ['commerce', 'staff', 'status'], staleTime: 30_000,
    queryFn: () => commerceRpc('staff_commerce_status', {}, staffStatus) });
}
export function useStaffPricing() {
  return useQuery({ queryKey: ['commerce', 'staff', 'pricing'],
    queryFn: async () => {
      const [terms, rules] = await Promise.all([
        rest('payment_event_terms?select=*', z.array(eventTerms)),
        rest('club_event_rules?select=*', z.array(rule)),
      ]);
      return {
        terms: new Map(terms.map((row) => [row.event_id, row])),
        rules: new Map(rules.map((row) => [row.event_id, row])),
      };
    } });
}
export function useStaffOffers() {
  return useQuery({ queryKey: ['commerce', 'staff', 'offers'],
    queryFn: () => rest('club_partner_offers?select=*', z.array(staffOffer)) });
}
export function useStaffRefunds(enabled: boolean) {
  return useQuery({ queryKey: ['commerce', 'staff', 'refunds'], enabled,
    queryFn: () => rest('payment_refunds?select=*&order=created_at.desc&limit=100', z.array(staffRefund)) });
}
export function useStaffSales() {
  return useQuery({ queryKey: ['commerce', 'staff', 'sales'],
    queryFn: () => rest(
      'payment_checkouts?select=*,profile:profiles(display_name)&order=created_at.desc&limit=100',
      z.array(staffSale),
    ) });
}
export function useStaffRefund() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { checkout: string; reason: string }) =>
      commerceRpc('request_ticket_refund', { checkout: input.checkout, reason: input.reason }, z.unknown()),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ['commerce'] }); },
  });
}
export function useCommerceAdmin() {
  const client = useQueryClient();
  const refresh = async () => { await client.invalidateQueries({ queryKey: ['commerce'] }); };
  const save = (kind: 'event' | 'event_rules' | 'offer', recordId: string | null, details: Record<string, unknown>) =>
    commerceRpc('staff_commerce_save', { kind, record_id: recordId, details }, uuid.nullable());
  const saveEvent = useMutation({
    mutationFn: (input: { eventId: string; amountMinor: number; cancellationEs: string; cancellationEn: string;
      refundCutoffHours: number; approved: boolean }) =>
      save('event', input.eventId, { amount_minor: input.amountMinor, cancellation_es: input.cancellationEs,
        cancellation_en: input.cancellationEn, refund_cutoff_hours: input.refundCutoffHours, approved: input.approved }),
    onSuccess: refresh });
  const saveRules = useMutation({
    mutationFn: (input: { eventId: string; included: boolean; publicBookingOpensAt: string | null; approved: boolean }) =>
      save('event_rules', input.eventId, { included: input.included,
        public_booking_opens_at: input.publicBookingOpensAt, approved: input.approved }),
    onSuccess: refresh });
  const saveOffer = useMutation({
    mutationFn: (input: { id: string | null } & Record<string, unknown>) => {
      const { id, ...details } = input;
      return save('offer', id, details);
    },
    onSuccess: refresh });
  return { saveEvent, saveRules, saveOffer };
}
