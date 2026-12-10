#!/usr/bin/env bash
#
# Export the web build and publish it to a Cloudflare Pages project.
#
# This script only deploys files. It does not create or change DNS records,
# attach custom domains, or touch Supabase, PayPal or the app stores — those
# stay manual steps so the live routing can be reviewed before it changes.
#
# Requirements:
#   Wrangler OAuth login, or CLOUDFLARE_API_TOKEN scoped to Pages:Edit
#   CLOUDFLARE_ACCOUNT_ID  optional; defaults to the NómadaLingo account
#
# Usage:
#   scripts/deploy-web.sh                    # export, verify, deploy PREVIEW
#   WEB_OUT=dist scripts/deploy-web.sh       # choose the export directory
#   SKIP_EXPORT=1 scripts/deploy-web.sh      # deploy an existing export
#   PAGES_PROJECT=nomadalingo scripts/deploy-web.sh
#
# Production promotion and domain cutover require separate owner approval.
# Tokens must never be printed or committed. Expo's .env loader does not export
# credentials into this shell; use Wrangler login rather than sourcing .env.

set -euo pipefail

# Existing preview points at production data. Do not publish from this branch.
echo 'Deployment disabled on staging development line pending isolated hosting.' >&2
exit 1

cd "$(dirname "$0")/.."

PROJECT="${PAGES_PROJECT:-nomadalingo}"
BRANCH="${PAGES_BRANCH:-commerce-preview}"
OUT="${WEB_OUT:-dist}"
ACCOUNT="${CLOUDFLARE_ACCOUNT_ID:-e398bd1787cad18b3aef117e59fba9a1}"

fail() { printf 'deploy-web: %s\n' "$1" >&2; exit 1; }

# Keep this helper preview-only, including when branch overrides are supplied.
# Confirm the project's production branch read-only before invoking it.
case "$BRANCH" in
  main|master|production) fail 'production branches are refused by this preview helper' ;;
esac

# The web bundle inlines every EXPO_PUBLIC_* value at build time. Refuse to
# publish an export that still contains a server secret or a private file.
if [ -z "${SKIP_EXPORT:-}" ]; then
  printf '==> export web build to %s\n' "$OUT"
  npx expo export -p web --output-dir "$OUT" >/dev/null
fi

[ -f "$OUT/index.html" ] || fail "$OUT/index.html is missing; the export did not finish"
[ -f "$OUT/_redirects" ] || fail "$OUT/_redirects is missing; deep links would 404 on Pages"

python3 scripts/prepare-pages-export.py "$OUT"

for leaked in .env .env.local .env.production node_modules; do
  if [ -e "$OUT/$leaked" ]; then fail "$OUT/$leaked must not be published"; fi
done

if grep -rIlE 'SUPABASE_SERVICE_ROLE_KEY|PAYPAL_CLIENT_SECRET|PAYPAL_WEBHOOK_ID|PAYPAL_RECONCILE_SECRET' "$OUT" >/dev/null 2>&1; then
  fail 'the export contains a server-only secret name; rebuild with a clean environment'
fi

printf '==> deploy %s to Cloudflare Pages project %s\n' "$OUT" "$PROJECT"
export CLOUDFLARE_ACCOUNT_ID="$ACCOUNT"
npx --yes wrangler@4 pages deploy "$OUT" \
  --project-name "$PROJECT" \
  --branch "$BRANCH" \
  --commit-dirty=true

printf '\nPreview uploaded. This does not promote it to the production branch.\n'
printf 'Custom domains and DNS are separate, reviewed steps: see docs/launches/nomadalingo-v2.md.\n'
