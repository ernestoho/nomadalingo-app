#!/usr/bin/env node
// Pure client-contract tests. No network, credentials, or production writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const id = '11111111-1111-4111-8111-111111111111';
function load(platform, origin, configuredOrigin) {
  const opened = [], invoked = [];
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('lib/data/commerce.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports, URL, process: { env: { EXPO_PUBLIC_COMMERCE_WEB_ORIGIN: configuredOrigin } }, window: { location: { origin, assign: url => { opened.push(url); } } },
    require(name) {
      if (name === 'react-native') return { Platform: { OS: platform }, Linking: { openURL: async url => { opened.push(url); } } };
      if (name === '@/lib/brand') return { BRAND_LINKS: { commerce: 'https://nomadalingo.com' } };
      if (name === '@/lib/backend') return { supabase: { functions: { invoke: async (service, input) => {
        invoked.push({ service, ...input }); return { data: { reference: id }, error: null };
      } } } };
      if (name.startsWith('@/') || name === 'react' || name === '@tanstack/react-query') return {};
      return require(name);
    },
  });
  return { api: exports, opened, invoked };
}
(async () => {
  for (const [platform, origin] of [['ios', ''], ['android', ''], ['web', 'https://app.nomadalingo.com'], ['web', 'https://evil.example']]) {
    const { api, invoked, opened } = load(platform, origin);
    assert.equal(api.isCommerceWebsite, false);
    for (const action of ['create', 'capture', 'refund', 'cancel']) {
      await assert.rejects(api.paymentAction('paypal-checkout', { action }));
      await assert.rejects(api.paymentAction('paypal-membership', { action }));
    }
    assert.equal(invoked.length, 0);
    await api.paymentAction('paypal-membership', { action: 'status' });
    assert.equal(invoked.length, 1);
    await api.openCommerceWebsite(`/event/${id}`);
    await api.openCommerceWebsite('/club-pass');
    assert.deepEqual(opened, [`https://nomadalingo.com/event/${id}`, 'https://nomadalingo.com/club-pass']);
    for (const path of ['//evil.example', '/event/../../auth', '/club-pass?token=secret', '/event/' + '-'.repeat(36)]) {
      await assert.rejects(api.openCommerceWebsite(path));
    }
    await assert.rejects(api.openApproval('https://www.sandbox.paypal.com/checkoutnow?token=TEST'));
  }
  const { api, invoked, opened } = load('web', 'https://nomadalingo.com');
  assert.equal(api.isCommerceWebsite, true);
  await api.paymentAction('paypal-checkout', { action: 'create', eventId: id });
  assert.equal(invoked.length, 1);
  const previewOrigin = 'https://commerce-preview.nomadalingo.pages.dev';
  const preview = load('web', previewOrigin, previewOrigin);
  assert.equal(preview.api.isCommerceWebsite, true);
  await preview.api.openCommerceWebsite('/club-pass');
  assert.equal(preview.opened[0], `${previewOrigin}/club-pass`);
  assert.equal(load('web', 'https://evil.example', 'https://evil.example').api.isCommerceWebsite, false);
  await api.openApproval('https://www.sandbox.paypal.com/checkoutnow?token=TEST');
  assert.equal(opened[0], 'https://www.sandbox.paypal.com/checkoutnow?token=TEST');
  for (const url of ['http://www.sandbox.paypal.com', 'https://evil.example', 'https://www.sandbox.paypal.com.evil.example']) {
    await assert.rejects(api.openApproval(url));
  }
  console.log('PASS: native/app-host purchase refusal, verified-status refresh, fixed-origin handoff, invalid destinations, website checkout contract');
})().catch(error => { console.error(error); process.exitCode = 1; });
