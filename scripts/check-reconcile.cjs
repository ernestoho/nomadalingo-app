#!/usr/bin/env node
// Pure reconcileOrder tests. No network, no credentials, no database.
// Pins the contract that a provider capture ID is persisted for EVERY capture
// status, not only COMPLETED — an out-of-band refund or reversal webhook can
// only find its checkout through that ID.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const zod = require('zod');

const CHECKOUT_ID = '3598dd13-d72c-4925-9467-be2dbb39e3eb';
const EVENT_ID = 'c450b6b8-b0c6-498f-ae9a-b08bbf63c458';
const USER_ID = 'a755d018-89a1-4d8a-94a8-fd71aab3f36a';
const ORDER_ID = '5AG01133TU342620W';
const CAPTURE_ID = '4CH42624W6889405F';
const MERCHANT_ID = 'Q687UR8DKMF66';

const checkoutRow = (captureId) => ({
  id: CHECKOUT_ID, user_id: USER_ID, event_id: EVENT_ID, environment: 'sandbox',
  amount_minor: 500, currency: 'USD', state: 'payment_pending',
  paypal_order_id: ORDER_ID, paypal_capture_id: captureId, approval_url: null,
  hold_expires_at: '2026-12-04 04:16:08.474991+00',
  created_at: '2026-12-04 04:01:08.474991+00',
});

const orderWith = (status, captureId = CAPTURE_ID) => ({
  id: ORDER_ID, status: 'COMPLETED',
  purchase_units: [{
    custom_id: CHECKOUT_ID, amount: { currency_code: 'USD', value: '5.00' },
    payee: { merchant_id: MERCHANT_ID },
    payments: { captures: [{ id: captureId, status, amount: { currency_code: 'USD', value: '5.00' } }] },
  }],
});

function load({ storedCaptureId, order }) {
  const state = { updates: [], rpcs: [], calls: [], checkout: checkoutRow(storedCaptureId ?? null) };
  const db = {
    from(table) {
      const filters = {};
      let op = 'select';
      let payload = null;
      const builder = {
        select: () => builder,
        update: (values) => { op = 'update'; payload = values; return builder; },
        eq: (column, value) => { filters[column] = value; return builder; },
        neq: (column, value) => { filters[column + '!neq'] = value; return builder; },
        in: (column, values) => { filters[column + '!in'] = values; return builder; },
        single: async () => ({ data: { ...state.checkout }, error: null }),
        then: (ok, fail) => {
          try {
            if (op === 'update') { state.updates.push({ payload, filters }); Object.assign(state.checkout, payload); ok({ data: null, error: null }); }
            else ok({ data: { ...state.checkout }, error: null });
          } catch (e) { fail(e); }
        },
      };
      return builder;
    },
    rpc: (name, args) => {
      state.rpcs.push({ name, args });
      if (name === 'finish_checkout_capture') state.checkout = { ...state.checkout, paypal_capture_id: args.capture_id, state: 'confirmed' };
      return Promise.resolve({ data: { ...state.checkout }, error: null });
    },
  };
  const paypal = async (path, method) => {
    state.calls.push(`${method ?? 'GET'} ${path}`);
    if (path === `/v2/checkout/orders/${ORDER_ID}`) return order;
    throw new Error(`unexpected provider path ${path}`);
  };
  const transpile = (file) => require('typescript').transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: require('typescript').ModuleKind.CommonJS, target: require('typescript').ScriptTarget.ES2022 },
  }).outputText;
  // The real paypal.ts provides the order schema and money parsing; only the
  // network function is replaced.
  const paypalModule = {};
  vm.runInNewContext(transpile('supabase/functions/_shared/paypal.ts'), {
    exports: paypalModule, URL, URLSearchParams, Date, Number, String, Error, console,
    Deno: { env: { get: (key) => (key === 'PAYPAL_ENV' ? 'sandbox' : undefined) } },
    fetch: () => { throw new Error('network disabled in tests'); },
    require(name) { if (name === 'npm:zod@4') return zod; return require(name); },
  });
  paypalModule.paypal = paypal;
  paypalModule.required = (key) => (key === 'PAYPAL_MERCHANT_ID' ? MERCHANT_ID : `test-${key}`);
  const moduleExports = {};
  vm.runInNewContext(transpile('supabase/functions/_shared/commerce.ts'), {
    exports: moduleExports, URL, URLSearchParams, Date, Number, String, Error, console,
    require(name) {
      if (name === 'npm:zod@4') return zod;
      if (name === './paypal.ts') return paypalModule;
      if (name === 'npm:@supabase/supabase-js@2') return { createClient: () => db };
      return require(name);
    },
  });
  return { api: moduleExports, state };
}

(async () => {
  // 1. A PENDING capture must persist the provider capture ID — the out-of-band
  //    refund webhook for it can only be routed through that ID.
  {
    const { api, state } = load({ storedCaptureId: null, order: orderWith('PENDING') });
    const result = await api.reconcileOrder(CHECKOUT_ID);
    assert.equal(result.state, 'payment_pending');
    const update = state.updates.find((u) => u.payload.state === 'payment_pending');
    assert.ok(update, 'the pending branch must write');
    assert.equal(update.payload.paypal_capture_id, CAPTURE_ID,
      'a pending capture must record its provider capture ID');
    assert.equal(JSON.stringify(update.filters['state!in']),
      JSON.stringify(['capturing', 'approval_pending', 'payment_pending']));
  }

  // 2. An existing capture ID is never overwritten by a different value.
  {
    const { api, state } = load({ storedCaptureId: 'OTHER', order: orderWith('PENDING') });
    await api.reconcileOrder(CHECKOUT_ID);
    const update = state.updates.find((u) => u.payload.state === 'payment_pending');
    assert.equal(update.payload.paypal_capture_id, 'OTHER', 'never clobber a known capture ID');
  }

  // 3. A refunded capture records the ID and moves to review_required; a seat
  //    that may have been paid is never auto-released here.
  {
    const { api, state } = load({ storedCaptureId: null, order: orderWith('REFUNDED') });
    const result = await api.reconcileOrder(CHECKOUT_ID);
    assert.equal(result.state, 'review_required');
    const update = state.updates.find((u) => u.payload.state === 'review_required');
    assert.ok(update);
    assert.equal(update.payload.paypal_capture_id, CAPTURE_ID,
      'the refund branch must also persist the capture ID');
    assert.deepEqual(state.rpcs.filter((r) => r.name === 'finish_checkout_capture'), []);
  }

  // 4. A COMPLETED capture still routes through the checked DB transition, which
  //    owns the capture ID write.
  {
    const { api, state } = load({ storedCaptureId: null, order: orderWith('COMPLETED') });
    const result = await api.reconcileOrder(CHECKOUT_ID);
    assert.equal(result.state, 'confirmed');
    assert.deepEqual(state.rpcs.map((r) => r.name), ['finish_checkout_capture']);
    assert.equal(state.rpcs[0].args.capture_id, CAPTURE_ID);
    assert.deepEqual(state.updates.filter((u) => u.payload.paypal_capture_id), []);
  }

  // 5. The checkout identity is re-verified against the order before anything
  //    is written: wrong custom_id, amount or merchant all refuse.
  for (const [label, mutate] of [
    ['custom_id', (o) => { o.purchase_units[0].custom_id = 'someone-else'; }],
    ['amount', (o) => { o.purchase_units[0].amount.value = '6.00'; }],
    ['merchant', (o) => { o.purchase_units[0].payee.merchant_id = 'OTHER'; }],
  ]) {
    const bad = orderWith('COMPLETED'); mutate(bad);
    const { api, state } = load({ storedCaptureId: null, order: bad });
    await assert.rejects(api.reconcileOrder(CHECKOUT_ID), /payment_verification_failed/, label);
    assert.deepEqual(state.updates, [], `${label}: nothing written on mismatch`);
  }

  console.log('check-reconcile: capture-ID persistence, review_required routing and identity checks OK');
})();
