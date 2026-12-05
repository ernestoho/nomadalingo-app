#!/usr/bin/env node
// Pure membership-reconciliation tests. No network, no credentials, no database.
// The provider stub reproduces what PayPal really answers: GET /transactions on a
// subscription that has not started billing is 404 RESOURCE_NOT_FOUND, which the
// real client raises as `paypal_http_404`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const zod = require('zod');

const MEMBERSHIP_ID = 'b6333412-bc84-4de8-8f6c-f1c975257773';
const PLAN_ID = 'club-pass-sandbox';
const SUBSCRIPTION_ID = 'I-D1PJ4372HAS5';
const PAYPAL_PLAN = 'P-1K097114XM1739615NMJABIQ';
const START = '2026-11-01T00:00:00Z';

const money = (value) => {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) throw new Error('invalid_money');
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
};

function load({ status, startTime = START, customId = MEMBERSHIP_ID, transactions, periods = [], cancelRequestedAt = null }) {
  const state = { updates: [], upserts: [], reversals: [], calls: [], periods };
  const resolve = (table, op, filters, payload) => {
    if (table === 'club_memberships') {
      if (op === 'update') { state.updates.push(payload); return null; }
      return { id: MEMBERSHIP_ID, user_id: '50ef80a5-3033-4390-9281-278f84cd0482', plan_id: PLAN_ID,
        environment: 'sandbox', paypal_subscription_id: SUBSCRIPTION_ID, approval_url: 'https://example.invalid/a',
        status: 'APPROVAL_PENDING', created_at: '2026-11-01 00:00:00.355762+00',
        cancellation_requested_at: cancelRequestedAt };
    }
    if (table === 'club_plans') {
      return { paypal_plan_id: PAYPAL_PLAN, amount_minor: 3000, currency: 'USD' };
    }
    if (table === 'club_paid_periods') {
      if (op === 'upsert') { state.upserts.push(payload); return null; }
      if (op === 'update') { state.reversals.push({ filters, payload }); return null; }
      return periods.find((p) => p.starts_at === filters.starts_at) ?? null;
    }
    throw new Error(`unexpected table ${table}`);
  };
  const db = {
    from(table) {
      const filters = {};
      let op = 'select';
      let payload = null;
      const builder = {
        select: () => builder,
        update: (values) => { op = 'update'; payload = values; return builder; },
        upsert: (values) => { op = 'upsert'; payload = values; return builder; },
        eq: (column, value) => { filters[column] = value; return builder; },
        single: async () => ({ data: resolve(table, op, filters, payload), error: null }),
        maybeSingle: async () => ({ data: resolve(table, op, filters, payload), error: null }),
        then: (ok, fail) => { try { ok({ data: resolve(table, op, filters, payload), error: null }); } catch (e) { fail(e); } },
      };
      return builder;
    },
  };
  const paypal = async (path) => {
    state.calls.push(path);
    if (path.startsWith(`/v1/billing/subscriptions/${SUBSCRIPTION_ID}/transactions`)) {
      if (transactions === '404') throw new Error('paypal_http_404');
      // PayPal returns only the transactions inside the requested window.
      const query = new URLSearchParams(path.slice(path.indexOf('?') + 1));
      const from = Date.parse(query.get('start_time'));
      const to = Date.parse(query.get('end_time'));
      return { transactions: transactions.filter((tx) => {
        const at = Date.parse(tx.time);
        return at >= from && at < to;
      }) };
    }
    if (path === `/v1/billing/subscriptions/${SUBSCRIPTION_ID}`) {
      return { id: SUBSCRIPTION_ID, plan_id: PAYPAL_PLAN, status, start_time: startTime,
        ...(customId ? { custom_id: customId } : {}), billing_info: { next_billing_time: '2027-01-04T10:00:00Z' } };
    }
    throw new Error(`unexpected provider path ${path}`);
  };
  const moduleExports = {};
  const code = ts.transpileModule(fs.readFileSync('supabase/functions/_shared/membership.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports: moduleExports,
    URL, URLSearchParams, Date, Number, String, Error,
    require(name) {
      if (name === 'npm:zod@4') return zod;
      if (name === './commerce.ts') {
        return {
          admin: () => db,
          checked: ({ data, error }) => { if (error) throw new Error(error.message); return data; },
        };
      }
      if (name === './paypal.ts') {
        return { environment: () => 'sandbox', minor: money, paypal };
      }
      return require(name);
    },
  });
  return { api: moduleExports, state };
}

const completed = (value = '30.00') => ({
  id: '4AA406232L396472M', status: 'COMPLETED', time: '2026-11-01T00:10:35.000Z',
  amount_with_breakdown: { gross_amount: { value, currency_code: 'USD' } },
});

(async () => {
  // 1. The exact production failure: a buyer has created the subscription but not
  //    approved it. PayPal answers 404 for transactions, and that must not be an
  //    error — it made every BILLING.SUBSCRIPTION.CREATED webhook return 503.
  {
    const { api, state } = load({ status: 'APPROVAL_PENDING', transactions: '404' });
    const result = await api.reconcileMembership(MEMBERSHIP_ID);
    assert.equal(result.status, 'APPROVAL_PENDING');
    assert.equal(state.calls.some((p) => p.includes('/transactions')), false,
      'a pending subscription is not queried for transactions at all');
    assert.equal(state.upserts.length, 0, 'no paid period before the payer approves');
    assert.deepEqual(state.updates.map((u) => u.status), ['APPROVAL_PENDING'], 'provider status is still synced');
  }

  // 2. Webhooks are unordered: a sale can arrive before the activation that makes
  //    it readable. The transient 404 is tolerated while the provider says APPROVED.
  {
    const { api, state } = load({ status: 'APPROVED', transactions: '404' });
    const result = await api.reconcileMembership(MEMBERSHIP_ID);
    assert.equal(result.status, 'APPROVED');
    assert.equal(state.upserts.length, 0);
    assert.equal(state.calls.some((p) => p.includes('/transactions')), true);
  }

  // 3. An active subscription funds exactly one period, anchored on start_time.
  {
    const { api, state } = load({ status: 'ACTIVE', transactions: [completed()] });
    await api.reconcileMembership(MEMBERSHIP_ID);
    assert.equal(state.upserts.length, 1);
    assert.deepEqual(
      { id: state.upserts[0].paypal_transaction_id, starts: state.upserts[0].starts_at,
        ends: state.upserts[0].ends_at, amount: state.upserts[0].amount_minor },
      { id: '4AA406232L396472M', starts: '2026-11-01T00:00:00.000Z', ends: '2026-12-01T00:00:00.000Z', amount: 3000 },
    );
  }

  // 4. A wrong amount never becomes an entitlement, and it is not silently skipped.
  {
    const { api } = load({ status: 'ACTIVE', transactions: [completed('29.00')] });
    await assert.rejects(api.reconcileMembership(MEMBERSHIP_ID), /subscription_amount_requires_review/);
  }

  // 5. A 404 on a subscription that has started billing is a real anomaly: the
  //    tolerance above must not swallow it.
  {
    const { api } = load({ status: 'ACTIVE', transactions: '404' });
    await assert.rejects(api.reconcileMembership(MEMBERSHIP_ID), /paypal_http_404/);
  }

  // 6. A subscription that is not ours is refused before any state changes.
  {
    const { api, state } = load({ status: 'ACTIVE', customId: 'someone-else', transactions: [] });
    await assert.rejects(api.reconcileMembership(MEMBERSHIP_ID), /subscription_mismatch/);
    assert.equal(state.updates.length, 0);
  }

  // 7. A reversed transaction withdraws the period instead of granting one.
  {
    const { api, state } = load({
      status: 'CANCELLED',
      transactions: [{ ...completed(), status: 'REVERSED' }],
      periods: [{ paypal_transaction_id: '4AA406232L396472M', starts_at: '2026-11-01T00:00:00.000Z' }],
    });
    await api.reconcileMembership(MEMBERSHIP_ID);
    assert.equal(state.reversals.length, 1);
    assert.equal(state.reversals[0].filters.paypal_transaction_id, '4AA406232L396472M');
    assert.equal(state.upserts.length, 0);
  }

  // 8. A member who cancels before approving: PayPal cannot cancel an unapproved
  //    subscription (404), so the recorded request closes it locally. This is the
  //    exact sandbox failure where a pending membership blocked a new one.
  {
    const { api, state } = load({ status: 'APPROVAL_PENDING', transactions: '404',
      cancelRequestedAt: '2026-12-05T19:29:08.219Z' });
    const result = await api.reconcileMembership(MEMBERSHIP_ID);
    assert.equal(result.status, 'CANCELLED');
    assert.deepEqual(state.updates.map((u) => u.status), ['CANCELLED'], 'closed locally, once');
    assert.equal(state.calls.some((p) => p.includes('/transactions')), false);
    assert.equal(state.upserts.length, 0);
  }

  // 9. A stale approval link used after the cancel request must not resume a
  //    renewal silently: the provider status is recorded, then the anomaly is
  //    raised so staff decide on the charge.
  {
    const { api, state } = load({ status: 'ACTIVE', transactions: [completed()],
      cancelRequestedAt: '2026-12-05T19:29:08.219Z' });
    await assert.rejects(api.reconcileMembership(MEMBERSHIP_ID), /cancellation_after_approval_requires_review/);
    assert.deepEqual(state.updates.map((u) => u.status), ['ACTIVE'], 'the live provider state is kept for review');
  }

  console.log('check-membership: 9 reconciliation cases OK');
})();
