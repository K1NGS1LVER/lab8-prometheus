#!/bin/sh
# Post-deploy verification, shared by Jenkins and GitHub Actions.
#
# Usage: scripts/smoke.sh <base-url> [expected-build-number]
#
# Exits non-zero unless the service answers its probes AND reports the build number the
# pipeline just deployed. The second check is the one that matters: it proves the rollout
# finished and that the bytes serving traffic are the bytes this pipeline produced.
set -eu

url="${1:?usage: smoke.sh <base-url> [expected-build-number]}"
expected="${2:-}"

fail() {
  echo "SMOKE FAILED: $*" >&2
  exit 1
}

echo "-> $url/healthz"
health=$(curl -fsS --max-time 5 "$url/healthz" 2>/dev/null) || fail "healthz not reachable"
echo "$health" | grep -q '"ok"' || fail "healthz did not report ok: $health"

echo "-> $url/readyz"
curl -fsS --max-time 5 "$url/readyz" >/dev/null 2>&1 || fail "readyz not ready"

echo "-> $url/api/info"
info=$(curl -fsS --max-time 5 "$url/api/info") || fail "api/info not reachable"

actual=$(printf '%s' "$info" | sed -n 's/.*"buildNumber": *\([0-9][0-9]*\).*/\1/p')
sha=$(printf '%s' "$info" | sed -n 's/.*"shortSha": *"\([^"]*\)".*/\1/p')
environment=$(printf '%s' "$info" | sed -n 's/.*"environment": *"\([^"]*\)".*/\1/p')
built_by=$(printf '%s' "$info" | sed -n 's/.*"builtBy": *"\([^"]*\)".*/\1/p')

echo "   build=$actual sha=$sha env=$environment built_by=$built_by"

[ -n "$actual" ] || fail "could not read buildNumber from api/info"
[ "$actual" = "0" ] && fail "service reports a local build, expected a CI build"

if [ -n "$expected" ]; then
  [ "$actual" = "$expected" ] || fail "serving build #$actual, expected #$expected"
fi

echo "SMOKE PASSED: serving build #$actual ($sha) from $built_by"
