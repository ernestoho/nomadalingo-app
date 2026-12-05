#!/usr/bin/env node
// Pure money-contract tests. No network, no credentials, no database.
// PayPal serialises amounts without trailing zeroes ("30.0"), so reading money
// must be decimal-aware; writing money stays fixed-width.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const zod = require('zod');

const moduleExports = {};
const code = ts.transpileModule(fs.readFileSync('supabase/functions/_shared/paypal.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(code, {
  exports: moduleExports,
  require(name) { return name === 'npm:zod@4' ? zod : require(name); },
  Deno: { env: { get: () => undefined } },
});
const { minor, amount } = moduleExports;

// Provider values that PayPal really returns, including the one-decimal form
// that made every Club Pass plan check fail with `invalid_money`.
for (const [input, expected] of [
  ['30.00', 3000], ['30.0', 3000], ['30', 3000],
  ['0.00', 0], ['0.0', 0], ['0', 0],
  ['5.00', 500], ['5.05', 505], ['0.07', 7], ['0.7', 70],
  ['1234.56', 123456], ['1000000.00', 100000000],
]) {
  assert.equal(minor(input), expected, `minor(${JSON.stringify(input)})`);
}

// Malformed or ambiguous money is never rounded into a number.
for (const input of ['5.001', '5,00', '-5.00', '+5.00', '5.', '.5', '', ' 5.00', '5.00 ', '5e3', 'abc', 'Infinity']) {
  assert.throws(() => minor(input), /invalid_money/, `minor(${JSON.stringify(input)}) must fail`);
}

// Writing stays fixed-width so provider request bodies never carry "30.0".
assert.equal(amount(3000), '30.00');
assert.equal(amount(0), '0.00');
assert.equal(amount(505), '5.05');
assert.equal(amount(7), '0.07');
for (const n of [0, 1, 7, 99, 100, 500, 3000, 123456]) {
  assert.equal(minor(amount(n)), n, `round trip ${n}`);
}
assert.throws(() => amount(-1), /invalid_money/);
assert.throws(() => amount(1.5), /invalid_money/);

// The response schema must accept the same provider forms, or a valid payment
// response would fail validation on its way to reconciliation.
for (const value of ['30.00', '30.0', '30', '0.00', '0']) {
  assert.equal(moduleExports.money.safeParse({ currency_code: 'USD', value }).success, true, `money accepts ${value}`);
}
for (const value of ['5.001', '5,00', '-5.00', 'abc', '']) {
  assert.equal(moduleExports.money.safeParse({ currency_code: 'USD', value }).success, false, `money refuses ${value}`);
}

console.log('check-money: 12 provider forms, 12 refusals, 8 round trips, 10 schema forms OK');
