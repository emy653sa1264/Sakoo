#!/usr/bin/env bash
# Checks are passed as strings and eval'd by check(), so the helpers are used and the quoting is intended.
# shellcheck disable=SC2016,SC2317
# Post-deploy smoke test:  deploy/smoke.sh https://seko.ir
# Read-only: checks the shell, deep links, PWA files, caching headers, API health and that the mock gateway is off.
set -uo pipefail
base=${1:?usage: smoke.sh <https://your-domain>}
base=${base%/}
fail=0
check() { if eval "$2"; then echo "ok   $1"; else echo "FAIL $1"; fail=1; fi; }
body() { curl -fsSL --max-time 15 "$base$1"; }
header() { curl -fsSI --max-time 15 "$base$1" | tr -d '\r' | grep -i "^$2:" | head -1; }
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$base$1"; }

check "home page serves the app shell"     '[[ "$(body /)" == *"<div id=\"root\">"* ]]'
check "deep link falls back to the shell"   '[[ "$(body /coach/finance)" == *"<div id=\"root\">"* ]]'
check "service worker is served"            '[[ "$(status /sw.js)" == 200 ]]'
check "service worker revalidates"          '[[ "$(header /sw.js cache-control)" == *no-cache* ]]'
check "shell and deep links revalidate"     '[[ "$(header /coach/finance cache-control)" == *no-cache* ]]'
check "hashed assets are long-lived"        '[[ "$(header "/assets/$(body / | grep -o "assets/[^\"]*\.js" | head -1 | cut -d/ -f2)" cache-control)" == *immutable* ]]'
check "a missing asset is 404, not the shell" '[[ "$(status /assets/does-not-exist.js)" == 404 ]]'
check "manifest is served"                  '[[ "$(body /manifest.webmanifest)" == *"start_url"* ]]'
check "api health: mongo and redis up"      '[[ "$(body /api/v1/health)" == *"\"mongo\":\"up\""*"\"redis\":\"up\""* ]]'
check "reference data answers"              '[[ "$(status /api/v1/reference/provinces)" == 200 ]]'
check "unknown api path is a JSON 404"      '[[ "$(status /api/v1/does-not-exist)" == 404 ]]'
check "mock payment gateway is disabled"    '[[ "$(status /api/v1/payments/mock-gateway/x)" == 404 ]]'
check "auth requires a session"             '[[ "$(status /api/v1/auth/me)" == 401 ]]'
if [[ "$base" == https://* ]]; then
  check "HSTS is set"                       '[[ -n "$(header / strict-transport-security)" ]]'
  check "http redirects to https"           '[[ "$(curl -s -o /dev/null -w "%{http_code}" "http://${base#https://}/")" == 30* ]]'
fi
exit $fail
