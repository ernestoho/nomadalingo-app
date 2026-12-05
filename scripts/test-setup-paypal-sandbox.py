#!/usr/bin/env python3
"""Offline tests for scripts/setup-paypal-sandbox.py.

No network, credentials, or Supabase writes: urllib is replaced by a recorder
and the private prompts are stubbed. Covers the Supabase configuration payload,
refusal paths, and the output-file rules approved for the sandbox-only flow.
"""
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
import urllib.error
import urllib.request

setup = importlib.util.spec_from_file_location(
    'setup_paypal_sandbox', Path(__file__).resolve().parent / 'setup-paypal-sandbox.py')
setup = importlib.util.module_from_spec(setup)
sys.modules['setup_paypal_sandbox'] = setup
setup.__spec__.loader.exec_module(setup)


class FakeOpener:
    def __init__(self, responses):
        self.requests = []
        self.responses = responses

    def open(self, req, timeout=None):
        self.requests.append(req)
        if len(self.requests) > len(self.responses):
            raise AssertionError('unexpected extra request; no response configured')
        outcome = self.responses[len(self.requests) - 1]
        if isinstance(outcome, urllib.error.HTTPError):
            raise outcome
        if outcome == 'network-error':
            raise OSError('connection refused')
        return outcome


class recorder:
    """Stand-in for an urlopen result usable as a context manager."""

    def __init__(self, status=200):
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def valid_result():
    return {
        'environment': 'sandbox', 'product_id': 'PROD-ABC123', 'plan_id': 'P-1BC234',
        'webhook_id': 'WH1234567', 'webhook_url': setup.WEBHOOK, 'merchant_id': 'MERCHANTID123',
        'merchant_id_verification': setup.MERCHANT_VERIFICATION, 'purchases_enabled': False,
        'project_ref': setup.PROJECT_REF, 'official_web_origin': setup.OFFICIAL_WEB_ORIGIN,
        'supabase_configuration': 'not_requested',
        'deferred_configuration': ['PAYPAL_RECONCILE_SECRET'], 'database_changed': False,
    }


class PromptTests(unittest.TestCase):
    def setUp(self):
        self.original_hidden = setup.hidden
        self.addCleanup(setattr, setup, 'hidden', self.original_hidden)

    def stub(self, value):
        prompts = []

        def fake_hidden(prompt):
            prompts.append(prompt)
            return value

        setup.hidden = fake_hidden
        return prompts

    def test_hidden_refuses_without_a_private_terminal(self):
        # In this runner getpass falls back to echo; the guard must abort instead.
        with self.assertRaisesRegex(setup.SetupError, 'private Terminal'):
            setup.hidden('X: ')

    def test_pat_is_read_via_hidden_prompt(self):
        prompts = self.stub('pat-token')
        opener = FakeOpener([recorder()])
        original = urllib.request.build_opener
        urllib.request.build_opener = lambda *args, **kwargs: opener
        try:
            setup.configure_supabase('CLIENT123', 'SECRET-VALUE', 'MERCHANTID123', valid_result())
        finally:
            urllib.request.build_opener = original
        self.assertEqual(len(prompts), 1)
        self.assertIn('Supabase', prompts[0])


class ConfigureSupabaseTests(unittest.TestCase):
    def setUp(self):
        self.opener = FakeOpener([recorder()])
        self.original = urllib.request.build_opener
        urllib.request.build_opener = lambda *args, **kwargs: self.opener
        self.original_hidden = setup.hidden
        setup.hidden = lambda prompt: 'pat-token'
        self.addCleanup(setattr, setup, 'hidden', self.original_hidden)
        self.addCleanup(setattr, urllib.request, 'build_opener', self.original)

    def call(self, result, client='CLIENT123', secret='SECRET-VALUE', merchant='MERCHANTID123'):
        setup.configure_supabase(client, secret, merchant, result)
        return self.opener.requests

    def test_writes_exactly_the_approved_sandbox_secrets(self):
        requests = self.call(valid_result())
        self.assertEqual(len(requests), 1)
        request = requests[0]
        self.assertEqual(request.full_url, setup.SECRETS_URL)
        self.assertEqual(request.get_method(), 'POST')
        self.assertTrue(request.get_header('Authorization').startswith('Bearer pat-token'))
        payload = json.loads(request.data)
        self.assertEqual(sorted(item['name'] for item in payload), sorted([
            'PAYPAL_ENV', 'PAYMENTS_ENABLED', 'PAYPAL_LIVE_APPROVED', 'PAYPAL_CLIENT_ID',
            'PAYPAL_CLIENT_SECRET', 'PAYPAL_MERCHANT_ID', 'PAYPAL_CLUB_PASS_PLAN_ID',
            'PAYPAL_WEBHOOK_ID', 'OFFICIAL_WEB_ORIGIN']))
        values = {item['name']: item['value'] for item in payload}
        self.assertEqual(values['PAYPAL_ENV'], 'sandbox')
        self.assertEqual(values['PAYMENTS_ENABLED'], 'false')
        self.assertEqual(values['PAYPAL_LIVE_APPROVED'], 'false')
        self.assertEqual(values['PAYPAL_MERCHANT_ID'], 'MERCHANTID123')
        self.assertEqual(values['PAYPAL_CLUB_PASS_PLAN_ID'], 'P-1BC234')
        self.assertEqual(values['PAYPAL_WEBHOOK_ID'], 'WH1234567')
        self.assertEqual(values['OFFICIAL_WEB_ORIGIN'], setup.OFFICIAL_WEB_ORIGIN)
        for name in values:
            self.assertFalse(name.startswith('SUPABASE_'))
            self.assertNotEqual(name, 'PAYPAL_RECONCILE_SECRET')

    def test_refuses_unverified_resources_before_any_request(self):
        with self.assertRaisesRegex(setup.SetupError, 'Verified product, plan, webhook and merchant'):
            self.call({**valid_result(), 'plan_id': None})
        with self.assertRaisesRegex(setup.SetupError, 'Verified product, plan, webhook and merchant'):
            self.call({**valid_result(), 'webhook_id': None})
        with self.assertRaisesRegex(setup.SetupError, 'Sandbox credentials and Business Merchant'):
            self.call(valid_result(), merchant='bad-id')
        with self.assertRaisesRegex(setup.SetupError, 'Sandbox credentials and Business Merchant'):
            self.call(valid_result(), client='')
        self.assertEqual(self.opener.requests, [])

    def test_status_only_errors_never_leak_provider_bodies(self):
        self.opener.responses = [urllib.error.HTTPError(setup.SECRETS_URL, 403, 'forbidden-token-leak', None, None)]
        with self.assertRaisesRegex(setup.SetupError, 'HTTP 403; no provider body logged'):
            self.call(valid_result())
        self.opener.responses = ['network-error']
        self.opener.requests = []
        with self.assertRaisesRegex(setup.SetupError, 'outcome may be unknown'):
            self.call(valid_result())

    def test_secret_values_reach_only_the_request(self):
        self.call(valid_result())
        request = self.opener.requests[0]
        body = request.data.decode()
        self.assertIn('SECRET-VALUE', body)
        self.assertNotIn('pat-token', body)  # PAT lives only in the header.


class OutputFileTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / 'sandbox-ids.json'

    def test_exclusive_creation_then_verified_update(self):
        setup.save_output(self.path, None, valid_result())
        saved = json.loads(self.path.read_text())
        self.assertEqual(saved['plan_id'], 'P-1BC234')
        bad = {**saved, 'merchant_id': 'MERCHANTID9999'}
        snapshot = self.path.read_bytes()
        with self.assertRaisesRegex(setup.SetupError, 'Invalid merchant in output file'):
            setup.save_output(self.path, snapshot, bad)
        self.assertEqual(self.path.read_bytes(), snapshot)
        unrelated = Path(self.directory.name) / 'unrelated.json'
        unrelated.write_text('{"keep": true}')
        with self.assertRaisesRegex(setup.SetupError, 'not an approved sandbox resource JSON'):
            setup.prepare_output(str(unrelated))

    def test_refuses_environment_files_and_symlinks(self):
        env_file = Path(self.directory.name) / '.env.sandbox'
        with self.assertRaisesRegex(setup.SetupError, 'never an environment file'):
            setup.prepare_output(str(env_file))
        link = Path(self.directory.name) / 'link.json'
        link.symlink_to(self.path)
        with self.assertRaisesRegex(setup.SetupError, 'non-symlink'):
            setup.prepare_output(str(link))


class CredentialHandshakeTests(unittest.TestCase):
    def setUp(self):
        self.opener = FakeOpener([recorder()])
        self.original = urllib.request.build_opener
        urllib.request.build_opener = lambda *args, **kwargs: self.opener
        self.addCleanup(setattr, urllib.request, 'build_opener', self.original)

    def test_token_401_guides_without_leaking(self):
        self.opener.responses = [urllib.error.HTTPError(setup.BASE + '/v1/oauth2/token', 401,
                                                        'unauthorized-body-should-not-appear', None, None)]
        with self.assertRaisesRegex(setup.SetupError, 'SANDBOX token endpoint') as raised:
            setup.oauth_token('not-a-real-basic-value')
        # The credential travels in the request header only, never in the message.
        self.assertNotIn('not-a-real-basic-value', str(raised.exception))

    def test_token_success_returns_access_token(self):
        class Body:
            def read(self, limit=-1):
                return b'{"access_token":"token-value","expires_in":32400}'
        self.opener.responses = [type('R', (), {'status': 200, 'read': Body.read, '__enter__': lambda s: s,
                                                '__exit__': lambda s, *a: False})()]
        self.assertEqual(setup.oauth_token('irrelevant'), 'token-value')

    def test_normalization_removes_stray_characters_only(self):
        import io
        from contextlib import redirect_stdout
        buffer = io.StringIO()
        with redirect_stdout(buffer):
            cleaned = setup.normalize_credential('abc\u200b def\u00a0', 'Client ID')
        self.assertEqual(cleaned, 'abcdef')
        self.assertIn('stray whitespace', buffer.getvalue())
        with redirect_stdout(buffer):
            unchanged = setup.normalize_credential('cleanvalue', 'Client Secret')
        self.assertEqual(unchanged, 'cleanvalue')
        self.assertEqual(buffer.getvalue().count('stray whitespace'), 1)


class PlanValidationTests(unittest.TestCase):
    def valid_plan(self, **overrides):
        plan = {'status': 'ACTIVE', 'quantity_supported': False,
                'billing_cycles': [{'tenure_type': 'REGULAR', 'sequence': 1, 'total_cycles': 0,
                                    'frequency': {'interval_unit': 'MONTH', 'interval_count': 1},
                                    'pricing_scheme': {'fixed_price': {'value': '30.00', 'currency_code': 'USD'}}}],
                'payment_preferences': {'auto_bill_outstanding': False,
                                        'setup_fee': {'value': '0.00', 'currency_code': 'USD'}}}
        plan.update(overrides)
        return plan

    def test_approved_terms_pass_and_mutations_fail(self):
        setup.validate_plan(self.valid_plan())
        setup.validate_plan(self.valid_plan(taxes={}))  # Empty object is PayPal noise, not a tax.
        mutations = [
            lambda p: (p.update(status='INACTIVE'), p)[1],
            lambda p: (p['billing_cycles'].append(dict(p['billing_cycles'][0])), p)[1],
            lambda p: (p['billing_cycles'][0].update(total_cycles=12), p)[1],
            lambda p: (p['billing_cycles'][0].update(sequence=2), p)[1],
            lambda p: (p['billing_cycles'][0]['frequency'].update(interval_unit='WEEK'), p)[1],
            lambda p: (p['billing_cycles'][0]['pricing_scheme']['fixed_price'].update(value='31.00'), p)[1],
            lambda p: (p['payment_preferences'].update(auto_bill_outstanding=True), p)[1],
            lambda p: (p['payment_preferences']['setup_fee'].update(value='1.00'), p)[1],
            lambda p: (p.update(quantity_supported=True), p)[1],
            lambda p: (p.update(taxes={'percentage': '10'}), p)[1],
        ]
        for mutate in mutations:
            with self.assertRaises(setup.SetupError, msg=str(mutate)):
                setup.validate_plan(mutate(self.valid_plan()))


class ReconcileSecretTests(unittest.TestCase):
    def configured(self):
        return {**valid_result(), 'supabase_configuration': 'accepted'}

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.opener = FakeOpener([recorder(), recorder()])
        self.original = urllib.request.build_opener
        urllib.request.build_opener = lambda *args, **kwargs: self.opener
        self.original_hidden = setup.hidden
        setup.hidden = lambda prompt: 'pat-token'
        self.addCleanup(setattr, setup, 'hidden', self.original_hidden)
        self.addCleanup(setattr, urllib.request, 'build_opener', self.original)
        self.ids = Path(self.directory.name) / 'ids.json'
        setup.save_output(self.ids, None, self.configured())

    def test_posts_single_secret_and_stages_github_copy(self):
        staged = Path(self.directory.name) / 'reconcile.txt'
        result = setup.set_reconcile_secret(self.ids, self.ids.read_bytes(), self.configured(),
                                            str(staged))
        self.assertEqual(result['reconcile_secret'], 'accepted')
        self.assertEqual(result['deferred_configuration'], [])
        request = self.opener.requests[0]
        self.assertEqual(request.get_method(), 'POST')
        payload = json.loads(request.data)
        self.assertEqual([item['name'] for item in payload], ['PAYPAL_RECONCILE_SECRET'])
        value = payload[0]['value']
        self.assertGreaterEqual(len(value), 60)
        self.assertEqual(staged.read_text().strip(), value)
        self.assertEqual(staged.stat().st_mode & 0o777, 0o600)
        # The updated resource file validates with the new fields.
        setup.validate_result(json.loads(self.ids.read_text()))

    def test_refuses_before_configuration_or_twice(self):
        unconfigured = {**valid_result(), 'supabase_configuration': 'not_requested'}
        with self.assertRaisesRegex(setup.SetupError, 'configure-supabase first'):
            setup.set_reconcile_secret(self.ids, self.ids.read_bytes(), unconfigured, None)
        self.assertEqual(self.opener.requests, [])
        configured = {**self.configured(), 'reconcile_secret': 'accepted', 'deferred_configuration': []}
        with self.assertRaisesRegex(setup.SetupError, 'desync'):
            setup.set_reconcile_secret(self.ids, self.ids.read_bytes(), configured, None)

    def test_refuses_existing_or_environment_staging_paths(self):
        existing = Path(self.directory.name) / 'exists.txt'
        existing.write_text('x')
        with self.assertRaisesRegex(setup.SetupError, 'must not already exist'):
            setup.set_reconcile_secret(self.ids, self.ids.read_bytes(), self.configured(), str(existing))
        env_like = Path(self.directory.name) / '.env.reconcile'
        with self.assertRaisesRegex(setup.SetupError, 'non-environment file'):
            setup.set_reconcile_secret(self.ids, self.ids.read_bytes(), self.configured(), str(env_like))
        self.assertEqual(len(self.opener.requests), 2)  # Both ran; Supabase write succeeded each time.


class CredentialsFileTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / 'pp-credentials.json'

    def write(self, content, mode=0o600):
        self.path.write_text(content)
        self.path.chmod(mode)
        return str(self.path)

    def test_reads_locked_json_with_optional_merchant(self):
        locked = self.write(json.dumps({'client_id': 'CID', 'client_secret': 'SEC'}))
        self.assertEqual(setup.load_credentials_file(locked), ('CID', 'SEC', None))
        with_merchant = self.write(json.dumps({'client_id': 'CID', 'client_secret': 'SEC',
                                               'merchant_id': 'MERCHANTID123'}))
        self.assertEqual(setup.load_credentials_file(with_merchant)[2], 'MERCHANTID123')

    def test_refuses_group_readable_symlink_and_bad_payloads(self):
        loose = self.write('{"client_id":"CID","client_secret":"SEC"}', mode=0o644)
        with self.assertRaisesRegex(setup.SetupError, 'chmod 600'):
            setup.load_credentials_file(loose)
        link = Path(self.directory.name) / 'link.json'
        link.symlink_to(loose)
        with self.assertRaisesRegex(setup.SetupError, 'never a symlink'):
            setup.load_credentials_file(str(link))
        missing_secret = self.write('{"client_id":"CID"}')
        with self.assertRaisesRegex(setup.SetupError, 'client_id and client_secret'):
            setup.load_credentials_file(missing_secret)
        bad_merchant = self.write('{"client_id":"CID","client_secret":"SEC","merchant_id":"short"}')
        with self.assertRaisesRegex(setup.SetupError, '13-character'):
            setup.load_credentials_file(bad_merchant)

    def test_derives_and_validates_payer_id(self):
        opener = FakeOpener([type('R', (), {'status': 200,
                                            'read': lambda self, limit=-1: json.dumps(
                                                {'payer_id': 'MERCHANTID123', 'user_id': 'x'}).encode(),
                                            '__enter__': lambda s: s,
                                            '__exit__': lambda s, *a: False})()])
        original = urllib.request.build_opener
        urllib.request.build_opener = lambda *args, **kwargs: opener
        try:
            self.assertEqual(setup.derive_merchant('token-unused'), 'MERCHANTID123')
            opener.requests.clear()
            opener.responses = [type('R', (), {'status': 200,
                                               'read': lambda self, limit=-1: b'{"payer_id":"SHORT"}',
                                               '__enter__': lambda s: s,
                                               '__exit__': lambda s, *a: False})()]
            with self.assertRaisesRegex(setup.SetupError, 'Could not derive'):
                setup.derive_merchant('token-unused')
        finally:
            urllib.request.build_opener = original
        self.assertIn('userinfo', opener.requests[0].full_url)


class PurchasesFlagValidationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.opener = FakeOpener([recorder()])
        self.original = urllib.request.build_opener
        urllib.request.build_opener = lambda *args, **kwargs: self.opener
        self.original_hidden = setup.hidden
        setup.hidden = lambda prompt: 'pat-token'
        self.addCleanup(setattr, setup, 'hidden', self.original_hidden)
        self.addCleanup(setattr, urllib.request, 'build_opener', self.original)

    def base(self, **overrides):
        result = {**valid_result(), 'supabase_configuration': 'accepted',
                  'reconcile_secret': 'accepted', 'deferred_configuration': []}
        result.update(overrides)
        return result

    def test_false_always_valid_true_only_when_configured(self):
        setup.validate_result(self.base(purchases_enabled=False))
        setup.validate_result(self.base(purchases_enabled=True))
        with self.assertRaisesRegex(setup.SetupError, 'refusing overwrite'):
            setup.validate_result({**self.base(purchases_enabled=True),
                                   'reconcile_secret': 'not_requested'})
        with self.assertRaisesRegex(setup.SetupError, 'refusing overwrite'):
            setup.validate_result({**self.base(purchases_enabled=True),
                                   'supabase_configuration': 'not_requested'})
        for bad in ('true', 1, None):
            with self.assertRaisesRegex(setup.SetupError, 'refusing overwrite'):
                setup.validate_result(self.base(purchases_enabled=bad))

    def test_enable_round_trip_through_file(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        path = Path(directory.name) / 'ids.json'
        setup.save_output(path, None, self.base(purchases_enabled=False))
        previous = json.loads(path.read_text())
        updated = setup.enable_sandbox_purchases(path, path.read_bytes(), previous)
        setup.save_output(path, path.read_bytes(), updated)
        self.assertTrue(json.loads(path.read_text())['purchases_enabled'])


class EnableSandboxTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.opener = FakeOpener([recorder()])
        self.original = urllib.request.build_opener
        urllib.request.build_opener = lambda *args, **kwargs: self.opener
        self.original_hidden = setup.hidden
        setup.hidden = lambda prompt: 'pat-token'
        self.addCleanup(setattr, setup, 'hidden', self.original_hidden)
        self.addCleanup(setattr, urllib.request, 'build_opener', self.original)
        self.ids = Path(self.directory.name) / 'ids.json'
        setup.save_output(self.ids, None, {**valid_result(), 'supabase_configuration': 'accepted',
                                           'reconcile_secret': 'accepted', 'deferred_configuration': []})

    def test_writes_enabled_flag_and_updates_file(self):
        result = setup.enable_sandbox_purchases(self.ids, self.ids.read_bytes(),
                                                json.loads(self.ids.read_text()))
        self.assertTrue(result['purchases_enabled'])
        payload = json.loads(self.opener.requests[0].data)
        self.assertEqual(payload, [{'name': 'PAYMENTS_ENABLED', 'value': 'true'}])
        setup.save_output(self.ids, self.ids.read_bytes(), result)
        updated = json.loads(self.ids.read_text())
        self.assertTrue(updated['purchases_enabled'])

    def test_refuses_without_worker_secret(self):
        not_ready = {**valid_result(), 'supabase_configuration': 'accepted'}
        with self.assertRaisesRegex(setup.SetupError, 'worker secret first'):
            setup.enable_sandbox_purchases(self.ids, self.ids.read_bytes(), not_ready)
        self.assertEqual(self.opener.requests, [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
