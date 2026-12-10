import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateStagingBackend, isSandboxApproval, STAGING_BACKEND_URL } from '../lib/staging-environment.ts';
const key = 'sb_publishable_' + 'a'.repeat(30);
test('accepts staging only', () => assert.deepEqual(validateStagingBackend(STAGING_BACKEND_URL,key),{url:STAGING_BACKEND_URL,key}));
for (const url of [undefined,'https://ccbxqpsxfgqqrwpkofba.supabase.co','http://kaomvtrzmdzpbqjevaqq.supabase.co',STAGING_BACKEND_URL+'.evil.test',STAGING_BACKEND_URL+'/rest/v1',STAGING_BACKEND_URL+':8443']) test('reject URL '+url,()=>assert.equal(validateStagingBackend(url,key),null));
for (const k of [undefined,'','sb_secret_'+ 'a'.repeat(30),'sb_publishable_replace_with_staging_key','eyJhbGciOiJIUzI1NiJ9']) test('reject invalid key '+String(k).slice(0,12),()=>assert.equal(validateStagingBackend(STAGING_BACKEND_URL,k),null));
test('sandbox approval only',()=>{assert.equal(isSandboxApproval('https://www.sandbox.paypal.com/checkoutnow'),true);for(const u of ['https://www.paypal.com/checkoutnow','https://www.sandbox.paypal.com.evil.test','https://user@www.sandbox.paypal.com','https://www.sandbox.paypal.com:8443','invalid'])assert.equal(isSandboxApproval(u),false)});
test('EAS profiles use staging and no auto increment',()=>{const {build}=JSON.parse(readFileSync('eas.json','utf8'));for(const n of ['development','preview','simulator']){assert.equal(build[n].environment,'preview');assert.equal(build[n].env.EXPO_PUBLIC_SUPABASE_URL,STAGING_BACKEND_URL);assert.equal(build[n].env.EXPO_PUBLIC_COMMERCE_ENABLED,'false');assert.equal(build[n].autoIncrement,false)}assert.equal(build['staging-simulator'].extends,'simulator');assert.equal(build.simulator.ios.simulator,true)});

import { assertStagingPaymentRuntime } from '../supabase/functions/_shared/staging-payment-runtime.ts';
test('server requires explicit staging project and sandbox',()=>{assert.equal(assertStagingPaymentRuntime(STAGING_BACKEND_URL,'sandbox'),'sandbox');for(const [url,mode] of [[STAGING_BACKEND_URL,'live'],[STAGING_BACKEND_URL,undefined],['https://ccbxqpsxfgqqrwpkofba.supabase.co','sandbox'],[undefined,'sandbox']])assert.throws(()=>assertStagingPaymentRuntime(url,mode),/staging_payment_environment_required/)});
