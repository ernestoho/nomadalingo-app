#!/usr/bin/env python3
"""Sandbox-only bootstrap. Credentials are prompted privately, never saved.

Default: inspect only. --create creates missing sandbox catalog/plan/webhook.
--configure-supabase privately writes sandbox settings with payments disabled.
This does not deploy functions, seed Supabase, enable purchases, or charge anyone.
"""
import argparse
import base64
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sys
import tempfile
import urllib.error
import urllib.request
import warnings

BASE = "https://api-m.sandbox.paypal.com"
PROJECT_REF = "ccbxqpsxfgqqrwpkofba"
OFFICIAL_WEB_ORIGIN = "https://commerce-preview.nomadalingo.pages.dev"
SECRETS_URL = f"https://api.supabase.com/v1/projects/{PROJECT_REF}/secrets"
WEBHOOK = f"https://{PROJECT_REF}.supabase.co/functions/v1/paypal-webhook"
NAME = "NomadaLingo Club Pass Sandbox"
PREFIXES = ("CHECKOUT.ORDER.", "PAYMENT.CAPTURE.", "PAYMENT.SALE.", "BILLING.SUBSCRIPTION.")
MERCHANT_VERIFICATION = "owner input; not inferred from MCP login"
ID_PATTERNS = {"product_id": r"PROD-[A-Z0-9]+", "plan_id": r"P-[A-Z0-9]+",
               "webhook_id": r"[A-Z0-9]+"}


class SetupError(RuntimeError):
    """Only deliberately sanitized messages may reach the terminal."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def hidden(prompt):
    # getpass otherwise falls back to echoing input when no private terminal exists.
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            return getpass.getpass(prompt).strip()
        except getpass.GetPassWarning:
            raise SetupError("A private Terminal is required; no credentials were read") from None


# PayPal Client IDs/Secrets and Merchant IDs never contain whitespace or
# zero-width characters; terminal pastes sometimes introduce both.
_STRAY = str.maketrans("", "", " \t\r\n\v\f\u200b\u200c\u200d\ufeff\u00a0")


def normalize_credential(value, label):
    if not value:
        return value
    cleaned = value.translate(_STRAY)
    if cleaned != value:
        print(f"{label} contained stray whitespace/zero-width characters; retried normalized.")
    return cleaned


def send(req, provider, discard_body=False):
    try:
        with urllib.request.build_opener(NoRedirect).open(req, timeout=30) as response:
            if not 200 <= response.status < 300:
                raise SetupError(f"{provider} returned an unexpected HTTP status")
            if discard_body:
                return None  # Never read/log the secrets endpoint's response body.
            raw = response.read(2_000_001)
            if len(raw) > 2_000_000:
                raise SetupError(f"{provider} response too large; refusing to continue")
            result = json.loads(raw) if raw else {}
            if not isinstance(result, dict):
                raise SetupError(f"{provider} response has an invalid format")
            return result
    except urllib.error.HTTPError as exc:
        raise SetupError(f"{provider} HTTP {exc.code}; no provider body logged; inspect before rerunning") from None
    except (OSError, ValueError):
        raise SetupError(f"{provider} request failed; outcome may be unknown; inspect before rerunning") from None


def load_credentials_file(path):
    """0600 JSON {client_id, client_secret, merchant_id?}. Never printed, deleted on success."""
    credentials = Path(path).expanduser().absolute()
    if credentials.is_symlink() or not credentials.is_file():
        raise SetupError("--credentials-file must be an existing regular file, never a symlink")
    if credentials.stat().st_mode & 0o177:
        raise SetupError("--credentials-file must be readable only by you: chmod 600 <file>")
    try:
        data = json.loads(credentials.read_text())
    except ValueError:
        raise SetupError("--credentials-file is not valid JSON") from None
    if not isinstance(data, dict):
        raise SetupError("--credentials-file must contain a JSON object")
    client = data.get("client_id")
    secret = data.get("client_secret")
    merchant = data.get("merchant_id")
    if not isinstance(client, str) or not isinstance(secret, str) or not client or not secret:
        raise SetupError("--credentials-file requires non-empty client_id and client_secret")
    if merchant is not None and (not isinstance(merchant, str) or not re.fullmatch(r"[A-Z0-9]{13}", merchant)):
        raise SetupError("--credentials-file merchant_id must be the 13-character Business ID, or omit it")
    return client, secret, merchant or None


def derive_merchant(token):
    """The app owner's Business payer ID doubles as the payee merchant_id."""
    info = request("/v1/identity/oauth2/userinfo?schema=paypalv1.1", token)
    payer = info.get("payer_id")
    if not isinstance(payer, str) or not re.fullmatch(r"[A-Z0-9]{13}", payer):
        raise SetupError("Could not derive the sandbox Business Merchant ID; type it when prompted")
    return payer


def oauth_token(basic):
    """The credential handshake. Nothing else runs until this succeeds."""
    try:
        auth = request("/v1/oauth2/token", basic=basic)
    except SetupError as exc:
        if "HTTP 401" in str(exc):
            raise SetupError(
                "PayPal rejected the Client ID/Secret pair for the SANDBOX token endpoint "
                "(HTTP 401). Nothing was created or changed; rerunning is safe. Check: "
                "the app is under Apps & Credentials → SANDBOX (not Live); the Secret is "
                "the rotated one belonging to this exact Client ID; the whole value was "
                "pasted (secrets are ~80 characters). Rerun without --create to probe "
                "credentials only.") from None
        raise
    token = auth.get("access_token")
    if not isinstance(token, str) or not token:
        raise SetupError("PayPal OAuth response is incomplete")
    return token


def request(path, token=None, payload=None, basic=None, request_id=None):
    if not path.startswith('/v1/') or any(c in path for c in ('#', '\r', '\n')):
        raise SetupError("Invalid sandbox API path")
    headers = {"Accept": "application/json"}
    if basic:
        headers["Authorization"] = "Basic " + basic
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        data = b"grant_type=client_credentials"
    else:
        headers["Authorization"] = "Bearer " + token
        headers["Content-Type"] = "application/json"
        data = None if payload is None else json.dumps(payload).encode()
    if request_id:
        headers["PayPal-Request-Id"] = request_id
    req = urllib.request.Request(BASE + path, data=data, headers=headers)
    return send(req, "PayPal")


def rows(result, key):
    batch = result.get(key)
    if not isinstance(batch, list) or any(not isinstance(row, dict) for row in batch):
        raise SetupError("Incomplete resource listing; refusing to create duplicates")
    return batch


def resource_id(resource, key):
    value = resource.get("id")
    if not isinstance(value, str) or not re.fullmatch(ID_PATTERNS[key], value):
        raise SetupError("Invalid sandbox resource ID")
    return value


def pages(path, key, token):
    collected = []
    for page in range(1, 101):
        sep = "&" if "?" in path else "?"
        result = request(f"{path}{sep}page={page}&page_size=20", token)
        batch = rows(result, key)
        collected.extend(batch)
        if len(batch) < 20:
            return collected
    raise SetupError("Pagination limit reached; refusing to create duplicates")


def choose(rows, label):
    if len(rows) > 1:
        raise SetupError(f"Multiple matching {label}; resolve duplicates before continuing")
    return rows[0] if rows else None


def validate_plan(plan):
    cycles = plan.get("billing_cycles", [])
    if plan.get("status") != "ACTIVE" or len(cycles) != 1:
        raise SetupError("Plan must be ACTIVE with exactly one billing cycle")
    cycle = cycles[0]
    price = cycle.get("pricing_scheme", {}).get("fixed_price", {})
    prefs = plan.get("payment_preferences", {})
    if not (cycle.get("tenure_type") == "REGULAR"
            and cycle.get("sequence") == 1
            and cycle.get("frequency") == {"interval_unit": "MONTH", "interval_count": 1}
            and cycle.get("total_cycles") == 0
            and price.get("currency_code") == "USD"
            and price.get("value") in ("30", "30.0", "30.00")
            and prefs.get("auto_bill_outstanding") is False
            and prefs.get("setup_fee", {}).get("value", "0") in ("0", "0.0", "0.00")
            and not plan.get("quantity_supported", False)
            and not plan.get("taxes")):
        raise SetupError("Existing plan does not match approved sandbox terms; not modifying it")


def validate_result(result):
    required = {"environment", "product_id", "plan_id", "webhook_id", "webhook_url",
                "merchant_id", "merchant_id_verification", "purchases_enabled"}
    optional = {"project_ref", "official_web_origin", "supabase_configuration",
                "deferred_configuration", "database_changed", "reconcile_secret"}
    purchases = result.get("purchases_enabled") if isinstance(result, dict) else None
    if (not isinstance(result, dict) or not required.issubset(result)
            or set(result) - required - optional
            or result.get("environment") != "sandbox"
            or result.get("webhook_url") != WEBHOOK
            or result.get("merchant_id_verification") != MERCHANT_VERIFICATION
            or type(purchases) is not bool
            or (purchases is True and (result.get("supabase_configuration") != "accepted"
                or result.get("reconcile_secret") != "accepted"))
            or result.get("project_ref", PROJECT_REF) != PROJECT_REF
            or result.get("official_web_origin", OFFICIAL_WEB_ORIGIN) != OFFICIAL_WEB_ORIGIN
            or result.get("supabase_configuration", "not_requested") not in ("not_requested", "accepted")
            or result.get("reconcile_secret", "not_requested") not in ("not_requested", "accepted")
            or result.get("deferred_configuration", ["PAYPAL_RECONCILE_SECRET"]) not in
            (["PAYPAL_RECONCILE_SECRET"], [], None)
            or result.get("database_changed", False) is not False):
        raise SetupError("Output is not an approved sandbox resource JSON file; refusing overwrite")
    for key in ID_PATTERNS:
        if result[key] is not None:
            resource_id({"id": result[key]}, key)
    merchant = result["merchant_id"]
    if merchant is not None and (not isinstance(merchant, str) or not re.fullmatch(r"[A-Z0-9]{13}", merchant)):
        raise SetupError("Invalid merchant in output file")


def prepare_output(path):
    if path is None:
        return None, None, {}
    output = Path(path).expanduser().absolute()
    if output.suffix != '.json' or output.name.startswith('.env') or output.is_symlink():
        raise SetupError("--output must be a non-symlink .json file, never an environment file")
    if not output.parent.is_dir():
        raise SetupError("Output parent directory must already exist")
    snapshot = output.read_bytes() if output.exists() else None
    previous = json.loads(snapshot) if snapshot is not None else {}
    if snapshot is not None:
        validate_result(previous)
    return output, snapshot, previous


def check_previous(previous, result):
    for key in (*ID_PATTERNS, "merchant_id"):
        if previous.get(key) is not None and previous[key] != result.get(key):
            raise SetupError("Saved sandbox resources differ; refusing overwrite or configuration")


def save_output(output, snapshot, result):
    validate_result(result)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', dir=output.parent, delete=False) as handle:
            temporary = Path(handle.name)
            json.dump(result, handle, indent=2)
            handle.write('\n')
            handle.flush()
            os.fsync(handle.fileno())
        if output.is_symlink() or (output.read_bytes() if output.exists() else None) != snapshot:
            raise SetupError("Output changed during setup; refusing overwrite")
        if snapshot is None:
            # Atomic exclusive publication: never replace a file created concurrently.
            os.link(temporary, output)
        else:
            os.replace(temporary, output)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def configure_supabase(client, secret, merchant, result):
    validate_result(result)
    if not client or not secret or not re.fullmatch(r"[A-Z0-9]{13}", merchant):
        raise SetupError("Sandbox credentials and Business Merchant ID are mandatory")
    if any(not result.get(key) for key in ID_PATTERNS) or result["merchant_id"] != merchant:
        raise SetupError("Verified product, plan, webhook and merchant are required before configuration")
    pat = hidden("Supabase management PAT (hidden; project secrets-write permission): ")
    if not pat or any(c.isspace() for c in pat):
        raise SetupError("A valid Supabase management PAT is required")
    # Verified 2026-12-03 against the public docs and OpenAPI CreateSecretBody:
    # https://supabase.com/docs/reference/api/v1-bulk-create-secrets
    # POST accepts [{name, value}]. Never list/get secrets or touch built-ins/reconcile.
    values = {"PAYPAL_ENV": "sandbox", "PAYMENTS_ENABLED": "false",
              "PAYPAL_LIVE_APPROVED": "false", "PAYPAL_CLIENT_ID": client,
              "PAYPAL_CLIENT_SECRET": secret, "PAYPAL_MERCHANT_ID": merchant,
              "PAYPAL_CLUB_PASS_PLAN_ID": result["plan_id"],
              "PAYPAL_WEBHOOK_ID": result["webhook_id"],
              "OFFICIAL_WEB_ORIGIN": OFFICIAL_WEB_ORIGIN}
    req = urllib.request.Request(SECRETS_URL, method="POST",
                                 data=json.dumps([{"name": name, "value": value}
                                                  for name, value in values.items()]).encode(),
                                 headers={"Authorization": "Bearer " + pat,
                                          "Content-Type": "application/json"})
    send(req, "Supabase", discard_body=True)


def set_reconcile_secret(output, snapshot, previous, reconcile_file):
    """Generate, post to Supabase, and optionally stage for GitHub. Never printed."""
    if previous.get("supabase_configuration") != "accepted":
        raise SetupError("Run --configure-supabase first; the worker secret belongs to the configured project")
    if previous.get("reconcile_secret") == "accepted":
        raise SetupError("A worker secret was already written; rotating it here would desync GitHub")
    pat = hidden("Supabase management PAT (hidden; project secrets-write permission): ")
    if not pat or any(c.isspace() for c in pat):
        raise SetupError("A valid Supabase management PAT is required")
    secret = secrets.token_hex(32)
    req = urllib.request.Request(SECRETS_URL, method="POST",
                                 data=json.dumps([{"name": "PAYPAL_RECONCILE_SECRET",
                                                   "value": secret}]).encode(),
                                 headers={"Authorization": "Bearer " + pat,
                                          "Content-Type": "application/json"})
    send(req, "Supabase", discard_body=True)
    if reconcile_file:
        staged = Path(reconcile_file).expanduser().absolute()
        if staged.is_symlink() or staged.name.startswith('.env'):
            raise SetupError("--reconcile-file must be a regular non-environment file; the secret WAS written to Supabase")
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(mode='w', dir=staged.parent, delete=False) as handle:
                temporary = Path(handle.name)
                handle.write(secret + '\n')
                handle.flush()
                os.fsync(handle.fileno())
            os.chmod(temporary, 0o600)
            if staged.exists():
                raise SetupError("--reconcile-file must not already exist; the secret WAS written to Supabase")
            os.replace(temporary, staged)
        finally:
            if temporary is not None and temporary.exists():
                temporary.unlink(missing_ok=True)
    return {**previous, "reconcile_secret": "accepted", "deferred_configuration": []}


def enable_sandbox_purchases(output, snapshot, previous):
    """Flip PAYMENTS_ENABLED=true. Sandbox-only, fixture-gated, never touches live."""
    if previous.get("reconcile_secret") != "accepted":
        raise SetupError("Set the worker secret first (--set-reconcile-secret); recovery must exist before purchases")
    pat = hidden("Supabase management PAT (hidden; project secrets-write permission): ")
    if not pat or any(c.isspace() for c in pat):
        raise SetupError("A valid Supabase management PAT is required")
    req = urllib.request.Request(SECRETS_URL, method="POST",
                                 data=json.dumps([{"name": "PAYMENTS_ENABLED",
                                                   "value": "true"}]).encode(),
                                 headers={"Authorization": "Bearer " + pat,
                                          "Content-Type": "application/json"})
    send(req, "Supabase", discard_body=True)
    return {**previous, "purchases_enabled": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--create", action="store_true", help="Create missing sandbox resources")
    parser.add_argument("--output", help="Save non-secret resource IDs as JSON for deployment")
    parser.add_argument("--configure-supabase", action="store_true",
                        help="Privately set sandbox secrets on the approved project; payments stay disabled")
    parser.add_argument("--probe", action="store_true",
                        help="Test the sandbox credential handshake only; lists nothing, creates nothing")
    parser.add_argument("--credentials-file",
                        help="0600 JSON with client_id/client_secret (and optional merchant_id); deleted on success")
    parser.add_argument("--set-reconcile-secret", action="store_true",
                        help="Privately generate and write PAYPAL_RECONCILE_SECRET to Supabase")
    parser.add_argument("--reconcile-file",
                        help="With --set-reconcile-secret: new 0600 file holding the same value for GitHub")
    parser.add_argument("--enable-sandbox", action="store_true",
                        help="Write PAYMENTS_ENABLED=true; sandbox fixtures only, live stays off")
    args = parser.parse_args()
    output, snapshot, previous = prepare_output(args.output)
    print("SANDBOX ONLY. Use the same REST app whose credentials are in Supabase.")
    if args.set_reconcile_secret:
        if not output:
            raise SetupError("--set-reconcile-secret requires --output pointing at the resource-ids file")
        result = set_reconcile_secret(output, snapshot, previous, args.reconcile_file)
        save_output(output, snapshot, result)
        print("PAYPAL_RECONCILE_SECRET written to Supabase. The value was never displayed.",
              "A copy was staged for GitHub at the --reconcile-file path." if args.reconcile_file
              else "No local copy was made.")
        return
    if args.enable_sandbox:
        if not output:
            raise SetupError("--enable-sandbox requires --output pointing at the resource-ids file")
        result = enable_sandbox_purchases(output, snapshot, previous)
        save_output(output, snapshot, result)
        print("PAYMENTS_ENABLED=true written for the SANDBOX app only. Live approval is still unset;",
              "a live checkout attempt would fail on PAYPAL_LIVE_APPROVED. Disable by writing false again.")
        return
    if args.credentials_file:
        client, secret, merchant = load_credentials_file(args.credentials_file)
        # Without a file merchant, the Business payer ID is derived after the
        # handshake; an explicit prompt would defeat non-interactive probing.
    else:
        client = normalize_credential(hidden("Sandbox Client ID (hidden): "), "Client ID")
        secret = normalize_credential(hidden("Rotated sandbox Client Secret (hidden): "), "Client Secret")
        merchant = normalize_credential(
            hidden("Sandbox Business Merchant ID (hidden; required for configuration): "), "Merchant ID")
    if merchant and not re.fullmatch(r"[A-Z0-9]{13}", merchant):
        raise SetupError("Merchant ID must be the 13-character sandbox Business account ID")
    if args.configure_supabase and not merchant:
        raise SetupError("Sandbox Business Merchant ID is mandatory for Supabase configuration")
    if previous.get("merchant_id") and previous["merchant_id"] != merchant:
        raise SetupError("Merchant differs from saved sandbox resource IDs")
    if not client or not secret:
        raise SetupError("Both sandbox credentials are required")
    basic = base64.b64encode(f"{client}:{secret}".encode()).decode()
    token = oauth_token(basic)
    if not merchant:
        merchant = derive_merchant(token)
        print(f"Derived the sandbox Business Merchant ID from the app owner: {merchant}")
    if args.probe:
        print("PayPal sandbox credential handshake OK. No listing, creation, or configuration was performed.")
        return
    # Stable per app/operation; catalog lookups also make reruns non-duplicating.
    def rid(operation):
        return hashlib.sha256(f"nomada-sandbox-v1:{client}:{operation}".encode()).hexdigest()[:38]

    product = choose([p for p in pages("/v1/catalogs/products", "products", token)
                      if p.get("name") == NAME], "products")
    if previous.get("product_id") and (not product or product.get("id") != previous["product_id"]):
        raise SetupError("Saved product not found; refusing duplicate creation")
    if not product and args.create:
        product = request("/v1/catalogs/products", token, {
            "name": NAME, "description": "Sandbox monthly membership for physical in-person events",
            "type": "SERVICE", "category": "EDUCATIONAL_AND_TEXTBOOKS",
        }, request_id=rid("product"))
    if not product:
        if args.configure_supabase:
            raise SetupError("Missing product; inspect or use --create before configuration")
        print("No matching product. Run with --create to create missing sandbox resources.")
        return
    product_id = resource_id(product, "product_id")
    product = request("/v1/catalogs/products/" + product_id, token)
    if (product.get("id") != product_id or product.get("name") != NAME
            or product.get("type") != "SERVICE" or product.get("category") != "EDUCATIONAL_AND_TEXTBOOKS"):
        raise SetupError("Product does not match approved sandbox resource")
    plan = choose([p for p in pages("/v1/billing/plans?product_id=" + product["id"], "plans", token)
                   if p.get("name") == NAME], "plans")
    if previous.get("plan_id") and (not plan or plan.get("id") != previous["plan_id"]):
        raise SetupError("Saved plan not found; refusing duplicate creation")
    if not plan and args.create:
        plan = request("/v1/billing/plans", token, {
            "product_id": product["id"], "name": NAME, "status": "ACTIVE",
            "billing_cycles": [{"frequency": {"interval_unit": "MONTH", "interval_count": 1},
                                "tenure_type": "REGULAR", "sequence": 1, "total_cycles": 0,
                                "pricing_scheme": {"fixed_price": {"value": "30.00", "currency_code": "USD"}}}],
            "payment_preferences": {"auto_bill_outstanding": False,
                                    "setup_fee": {"value": "0.00", "currency_code": "USD"}},
        }, request_id=rid("plan"))
    if plan:
        plan_id = resource_id(plan, "plan_id")
        details = request("/v1/billing/plans/" + plan_id, token)
        if (details.get("id") != plan_id or details.get("name") != NAME
                or details.get("product_id") != product["id"]):
            raise SetupError("Plan identity/product mismatch")
        validate_plan(details)
    elif args.configure_supabase:
        raise SetupError("Missing plan; refusing Supabase configuration")

    available = request("/v1/notifications/webhooks-event-types", token)
    events = sorted(e["name"] for e in rows(available, "event_types")
                    if e["name"].startswith(PREFIXES))
    if not all(any(e.startswith(prefix) for e in events) for prefix in PREFIXES):
        raise SetupError("Expected webhook event families are missing; refusing incomplete setup")
    hooks = rows(request("/v1/notifications/webhooks", token), "webhooks")
    hook = choose([h for h in hooks if h.get("url") == WEBHOOK], "webhooks")
    if previous.get("webhook_id") and (not hook or hook.get("id") != previous["webhook_id"]):
        raise SetupError("Saved webhook not found; refusing duplicate creation")
    if not hook and args.create:
        hook = request("/v1/notifications/webhooks", token, {
            "url": WEBHOOK, "event_types": [{"name": event} for event in events],
        })
    if hook:
        hook_id = resource_id(hook, "webhook_id")
        hook = request("/v1/notifications/webhooks/" + hook_id, token)
        if hook.get("id") != hook_id or hook.get("url") != WEBHOOK:
            raise SetupError("Webhook identity/URL mismatch")
        subscribed = {e["name"] for e in rows(hook, "event_types")}
        if "*" not in subscribed and not set(events).issubset(subscribed):
            raise SetupError("Existing webhook is missing required events; not changing it automatically")
    elif args.configure_supabase:
        raise SetupError("Missing webhook; refusing Supabase configuration")
    result = {"environment": "sandbox", "product_id": product["id"],
                      "plan_id": plan["id"] if plan else None,
                      "webhook_id": hook["id"] if hook else None,
                      "webhook_url": WEBHOOK,
                      "merchant_id": merchant or None,
                       "merchant_id_verification": MERCHANT_VERIFICATION,
                       "purchases_enabled": False, "project_ref": PROJECT_REF,
                       "official_web_origin": OFFICIAL_WEB_ORIGIN,
                       "supabase_configuration": "not_requested",
                       "deferred_configuration": ["PAYPAL_RECONCILE_SECRET"],
                       "database_changed": False}
    check_previous(previous, result)
    if args.configure_supabase:
        configure_supabase(client, secret, merchant, result)
        result["supabase_configuration"] = "accepted"
    if output:
        save_output(output, snapshot, result)
    if args.credentials_file:
        Path(args.credentials_file).expanduser().unlink(missing_ok=True)
        print("The credentials file was deleted.")
    print(json.dumps(result, indent=2))
    print("Only share the facts above. Credentials were not saved locally. No purchase was enabled.")
    print("PAYPAL_RECONCILE_SECRET deferred to a separate private step; existing value untouched, presence not checked.")


def run():
    try:
        main()
    except SetupError as exc:
        print(f"Setup stopped: {exc}", file=sys.stderr)
        return 1
    except (KeyboardInterrupt, EOFError):
        print("\nCancelled; rerun to inspect/reuse any resources already created.", file=sys.stderr)
        return 1
    except Exception:
        # Malformed provider data, local I/O errors, and header errors can contain
        # credentials in their exception messages. Never print them or a traceback.
        print("Setup stopped: invalid response or local I/O failure; details suppressed. Inspect before rerunning.",
              file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(run())
