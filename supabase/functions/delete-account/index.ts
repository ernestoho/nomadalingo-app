// Deletes the calling user's account.
//
// App Store guideline 5.1.1(v) requires in-app account deletion, and the
// function must never delete an arbitrary user id — it only ever acts on the
// identity proven by the caller's JWT.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { environment, paypal } from '../_shared/paypal.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return json({ error: 'missing_authorization' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: 'server_misconfigured' }, 500);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Resolve the caller from their token. Never trust a user id from the body.
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) {
    return json({ error: 'invalid_token' }, 401);
  }

  const userId = userData.user.id;

  // A Club Pass subscription bills independently of this account. Deleting the
  // profile would orphan it — the member would keep being charged with no way
  // to cancel. So renewal is cancelled first, and deletion fails closed when
  // that cannot be confirmed.
  const open = await admin
    .from('club_memberships')
    .select('id,paypal_subscription_id,status,environment')
    .eq('user_id', userId)
    .not('status', 'in', '(CANCELLED,EXPIRED)');
  if (open.error) {
    return json({ error: 'account_unavailable' }, 500);
  }
  const subscriptions = (open.data ?? []).filter((row) => row.paypal_subscription_id);
  if (subscriptions.length > 0) {
    if (subscriptions.some((row) => row.environment !== environment())) {
      return json({ error: 'subscription_environment_mismatch' }, 409);
    }
    try {
      for (const row of subscriptions) {
        await paypal(
          `/v1/billing/subscriptions/${encodeURIComponent(row.paypal_subscription_id)}/cancel`,
          'POST',
          { reason: 'Account deletion requested in the app' },
        );
      }
    } catch {
      // Never report the account as deleted when a renewal may still charge it.
      return json({ error: 'subscription_cancel_failed' }, 409);
    }
    const cancelled = await admin
      .from('club_memberships')
      .update({ status: 'CANCELLED', cancellation_requested_at: new Date().toISOString() })
      .in('id', subscriptions.map((row) => row.id));
    if (cancelled.error) {
      return json({ error: 'subscription_cancel_failed' }, 409);
    }
  }

  // Profiles, messages, requests, blocks and reports cascade from auth.users.
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    return json({ error: deleteError.message }, 500);
  }

  return json({ deleted: true });
});
