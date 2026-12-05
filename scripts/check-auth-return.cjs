#!/usr/bin/env node
// Return-route contract only: no OTP email or backend request is sent.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function compile(file, resolve) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require: resolve });
  return exports;
}
const navigation = compile('lib/navigation.ts', () => ({}));
for (const path of ['https://evil.example', '//evil.example', '/\\evil.example', '/(auth)', '/(auth)/onboarding', '/event/\nfoo']) {
  assert.equal(navigation.safeNext(path), null);
}
const eventPath = '/event/11111111-1111-4111-8111-111111111111';
assert.equal(navigation.safeNext(eventPath), eventPath);
assert.equal(navigation.safeNext('/club-pass?reference=opaque'), '/club-pass?reference=opaque');
function guard({ segments, pathname, next, user, onboarded }) {
  const api = compile('components/AuthRouteGuard.tsx', name => {
    if (name === 'expo-router') return {
      Redirect: 'Redirect', useSegments: () => segments,
      usePathname: () => pathname, useLocalSearchParams: () => ({ next }),
    };
    if (name === '@/lib/navigation') return navigation;
    if (name === '@/lib/auth') return { useAuth: () => ({ user, isLoading: false }) };
    if (name === '@/lib/i18n') return { useI18n: () => ({ language: 'en' }) };
    if (name === '@/lib/data/mvp') return { useProfile: () => ({ data: { onboarding_completed_at: onboarded ? '2026-12-03' : null } }) };
    if (name.startsWith('@/components/')) return {};
    return require(name);
  });
  return api.AuthRouteGuard({ children: 'screen' });
}
const signedOut = guard({ segments: ['event', '[id]'], pathname: eventPath });
assert.equal(signedOut.props.href.params.next, eventPath);
const signedIn = guard({ segments: ['(auth)'], pathname: '/', next: eventPath, user: { id: 'member' }, onboarded: true });
assert.equal(signedIn.props.href, eventPath);
const newMember = guard({ segments: ['event', '[id]'], pathname: eventPath, user: { id: 'member' }, onboarded: false });
assert.equal(newMember.props.href.params.next, eventPath);
const onboardingDone = guard({ segments: ['(auth)', 'onboarding'], pathname: '/onboarding', next: eventPath, user: { id: 'member' }, onboarded: true });
assert.equal(onboardingDone.props.href, eventPath);
console.log('PASS: safe return paths, ticket sign-in handoff, existing-member return, onboarding return');
