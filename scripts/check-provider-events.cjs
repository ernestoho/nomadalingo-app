#!/usr/bin/env node
// Pure routing tests for verified PayPal webhook events. No network, no
// credentials, no database. The stubs record which provider IDs are looked up so
// the assertions are about routing, not about the provider.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const zod = require('zod');

function load() {
  const calls = { refunds: [], memberships: [], checkouts: [], reconciled: [], refunded: [] };
  // Chainable PostgREST stub: every `eq` is recorded and the builder is a
  // thenable resolving to the rows configured for that table.
  const table = (name) => {
    const filters = [];
    const rows = () => ({
      payment_refunds: (f) => (f.paypal_refund_id === 'REFUND-1' ? [{ id: 'refund-row' }] : []),
      club_memberships: (f) => {
        if (f.paypal_subscription_id === 'I-SUB-1') return [{ id: 'membership-row' }];
        if (f.paypal_order_id === 'PASS-ORDER' || f.paypal_capture_id === 'PASS-CAP') return [{ id: 'pass-row' }];
        return [];
      },
      payment_checkouts: (f) => {
        if (f.paypal_order_id === 'ORDER-1') return [{ id: 'checkout-by-order' }];
        if (f.paypal_capture_id === 'CAPTURE-1') return [{ id: 'checkout-by-capture' }];
        return [];
      },
    })[name](Object.fromEntries(filters));
    const builder = {
      select: () => builder,
      eq: (column, value) => { filters.push([column, value]); return builder; },
      single: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve, reject) => {
        try {
          const out = { data: rows(), error: null };
          if (name === 'payment_refunds') calls.refunds.push(Object.fromEntries(filters));
          if (name === 'club_memberships') calls.memberships.push(Object.fromEntries(filters));
          if (name === 'payment_checkouts') calls.checkouts.push(Object.fromEntries(filters));
          resolve(out);
        } catch (error) { reject(error); }
      },
    };
    return builder;
  };
  const db = { from: table };
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('supabase/functions/_shared/provider-events.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports, require(name) {
      if (name === 'npm:zod@4') return zod;
      if (name === 'npm:@supabase/supabase-js@2') return {};
      if (name === './paypal.ts') return { environment: () => 'sandbox' };
      if (name === './membership.ts') return {
        // Both entrypoints route to the same harness recorder; the production
        // dispatcher picks the flow from the stored provider IDs.
        reconcileMembership: async (id) => { calls.memberships.push({ reconciled: id }); },
        reconcileMembershipRecord: async (id) => { calls.memberships.push({ reconciled: id }); },
      };
      if (name === './commerce.ts') return {
        checked: (result) => { if (result.error) throw new Error(result.error.message); return result.data; },
        reconcileOrder: async (id, capture) => { calls.reconciled.push({ id, capture }); },
        processRefund: async (id) => { calls.refunded.push(id); },
      };
      return require(name);
    },
  });
  return { api: exports, calls, db };
}

const event = (event_type, resource) => ({ id: 'WH-1', event_type, resource });

(async () => {
  // 1. A refund resource names the refund, not the capture. Its `up` link must
  //    still reach the checkout that owns the capture.
  {
    const { api, calls, db } = load();
    const matched = await api.applyProviderEvent(db, event('PAYMENT.CAPTURE.REFUNDED', {
      id: 'REFUND-1',
      status: 'COMPLETED',
      links: [
        { rel: 'self', href: 'https://api.sandbox.paypal.com/v2/payments/refunds/REFUND-1' },
        { rel: 'up', href: 'https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE-1' },
      ],
    }));
    assert.equal(matched, true);
    assert.deepEqual(calls.refunded, ['refund-row'], 'our own refund settles through the refund ledger');
    assert.ok(calls.checkouts.some((f) => f.paypal_capture_id === 'CAPTURE-1'),
      'the capture from the up link reaches the checkout');
  }

  // 2. An out-of-band refund has no local refund row: the capture still routes
  //    so reconciliation can flag the checkout instead of leaving the seat sold.
  {
    const { api, calls, db } = load();
    const matched = await api.applyProviderEvent(db, event('PAYMENT.CAPTURE.REFUNDED', {
      id: 'REFUND-UNKNOWN',
      resources: undefined,
      links: [{ rel: 'up', href: 'https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE-1' }],
    }));
    assert.equal(matched, true);
    assert.equal(calls.refunded.length, 0, 'no refund ledger row is invented');
    assert.deepEqual(calls.reconciled.map((r) => r.id), ['checkout-by-capture']);
    assert.equal(calls.reconciled[0].capture, false, 'a refund is never turned into a capture attempt');
  }

  // 3. Order approval still triggers capture; unrelated IDs still match nothing.
  {
    const { api, calls, db } = load();
    const matched = await api.applyProviderEvent(db, event('CHECKOUT.ORDER.APPROVED', { id: 'ORDER-1' }));
    assert.equal(matched, true);
    assert.deepEqual(calls.reconciled, [{ id: 'checkout-by-order', capture: true }]);
  }
  {
    const { api, calls, db } = load();
    const matched = await api.applyProviderEvent(db, event('PAYMENT.CAPTURE.COMPLETED', {
      id: 'SOME-OTHER-CAPTURE', links: [{ rel: 'up', href: 'https://api.sandbox.paypal.com/v2/checkout/orders/ORDER-9' }],
    }));
    assert.equal(matched, false, 'an unknown capture stays retryable rather than being dropped');
    assert.equal(calls.reconciled.length, 0);
  }

  // 4. Subscription lifecycle still routes by subscription ID.
  {
    const { api, calls, db } = load();
    assert.equal(await api.applyProviderEvent(db, event('BILLING.SUBSCRIPTION.CANCELLED', { id: 'I-SUB-1' })), true);
    assert.ok(calls.memberships.some((f) => f.reconciled === 'membership-row'));
  }

  // 5. Relevance gate: informational events are retained but never retried.
  assert.equal(load().api.isRelevantProviderEvent('PAYMENT.CAPTURE.REFUNDED'), true);
  assert.equal(load().api.isRelevantProviderEvent('CHECKOUT.ORDER.APPROVED'), true);
  assert.equal(load().api.isRelevantProviderEvent('CUSTOMER.DISPUTE.CREATED'), false);

  // 6. A malformed resource without an id cannot be routed by custom_id, which
  //    is deliberately not an authority.
  {
    const { api, calls, db } = load();
    assert.equal(await api.applyProviderEvent(db, event('PAYMENT.CAPTURE.COMPLETED', { custom_id: 'checkout-by-order' })), false);
    assert.equal(calls.reconciled.length, 0);
  }

  // 7. An annual-pass order carries no subscription ID; it is found by its
  //    stored order ID and reconciled through the membership dispatcher.
  {
    const { api, calls, db } = load();
    assert.equal(await api.applyProviderEvent(db, event('CHECKOUT.ORDER.APPROVED', { id: 'PASS-ORDER' })), true);
    assert.ok(calls.memberships.some((f) => f.reconciled === 'pass-row'), 'the pass order reaches its membership');
    assert.equal(calls.reconciled.length, 0, 'a pass order is not a ticket checkout');
  }

  console.log('check-provider-events: 7 routing cases OK');
})();
