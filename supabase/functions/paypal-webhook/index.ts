import { z } from 'npm:zod@4';
import { admin, checked } from '../_shared/commerce.ts';
import { environment, paypal, required } from '../_shared/paypal.ts';
import { applyProviderEvent, isRelevantProviderEvent, providerEvent } from '../_shared/provider-events.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > 1024 * 1024) return new Response(null, { status: 413 });
    const body: unknown = JSON.parse(raw);
    const event = providerEvent.parse(body);
    const header = (name: string) => {
      const value = req.headers.get(name);
      if (!value) throw new Error('missing_signature');
      return value;
    };
    const verification = z.object({ verification_status: z.string() }).parse(await paypal('/v1/notifications/verify-webhook-signature', 'POST', {
      transmission_id: header('paypal-transmission-id'), transmission_time: header('paypal-transmission-time'),
      cert_url: header('paypal-cert-url'), auth_algo: header('paypal-auth-algo'), transmission_sig: header('paypal-transmission-sig'),
      webhook_id: required('PAYPAL_WEBHOOK_ID'), webhook_event: body,
    }));
    if (verification.verification_status !== 'SUCCESS') return new Response(null, { status: 401 });
    const db = admin();
    checked(await db.from('paypal_webhook_events').upsert(
      { environment: environment(), event_id: event.id, event_type: event.event_type, payload: body },
      { onConflict: 'environment,event_id', ignoreDuplicates: true }));
    const stored = checked(await db.from('paypal_webhook_events').select('state')
      .eq('environment', environment()).eq('event_id', event.id).single());
    if (stored.state === 'processed') return new Response(null, { status: 200 });
    // Identify only through stored provider IDs. custom_id and payer email are
    // not routing authorities. Irrelevant event types are dispositioned as
    // processed (retained for audit, never retried); relevant events without a
    // stored mapping stay retryable for the scheduled worker.
    const matched = await applyProviderEvent(db, event);
    const state = matched || !isRelevantProviderEvent(event.event_type) ? 'processed' : 'retry';
    checked(await db.from('paypal_webhook_events').update({ state, processed_at: new Date().toISOString() })
      .eq('environment', environment()).eq('event_id', event.id));
    // Durable receipt is acknowledged even when reconciliation needs a retry.
    return new Response(null, { status: 200 });
  } catch (error) {
    return new Response(null, { status: error instanceof Error && error.message === 'missing_signature' ? 401 : 503 });
  }
});
