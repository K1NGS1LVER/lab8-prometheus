#!/bin/sh
# Post-deploy verification of the monitoring path, called from the Jenkins Observe stage.
#
# Usage: scripts/check-monitoring.sh <prometheus-base-url> [expected-build-number]
#
# The point is not "Prometheus is up". It is "Prometheus is scraping THIS build". A deploy
# that rolled out new pods but left them undiscovered is exactly the failure the dashboards
# would hide, because an empty graph looks like a quiet service.
#
# On a cold cluster the new pods are not scraped the instant the rollout returns: the first
# scrape is up to one interval away, and discovery may be a beat behind that. So the target
# assertions poll for a bounded window. A genuinely undiscovered target still fails, just
# after the window instead of in the same second.
set -eu

prom="${1:?usage: check-monitoring.sh <prometheus-base-url> [expected-build-number]}"
expected="${2:-}"
window="${3:-120}"

fail() {
  echo "MONITORING FAILED: $*" >&2
  exit 1
}

query() {
  curl -fsS --max-time 10 -G "$prom/api/v1/query" --data-urlencode "query=$1"
}

value_of() {
  printf '%s' "$1" | jq -r '.data.result[0].value[1] // empty'
}

echo "-> $prom/api/v1/query?query=up{job=\"buildbeacon\"}"

deadline=$(( $(date +%s) + window ))
up=""
build=""
while [ "$(date +%s)" -lt "$deadline" ]; do
  up=$(value_of "$(query 'sum(up{job="buildbeacon"})')")
  build=$(value_of "$(query 'max(buildbeacon_build_number{job="buildbeacon"})')")
  if [ -n "$up" ] && [ "$up" -ge 1 ] && [ -n "$build" ] && [ "$build" -gt 0 ]; then
    break
  fi
  sleep 5
done

[ -n "$up" ] || fail "Prometheus returned no buildbeacon target after ${window}s"
[ "$up" -ge 1 ] 2>/dev/null || fail "no buildbeacon target is up after ${window}s (sum=$up)"

echo "-> build number scraped from the running pods"
[ -n "$build" ] || fail "Prometheus has no buildbeacon_build_number series after ${window}s"
[ "$build" -gt 0 ] 2>/dev/null || fail "scraped build number is $build, expected a CI build"

if [ -n "$expected" ]; then
  [ "$build" = "$expected" ] || fail "Prometheus reports build #$build, expected #$expected"
fi

echo "-> alert rules loaded"
rules=$(curl -fsS --max-time 10 "$prom/api/v1/rules")
for rule in BuildbeaconDown BuildbeaconHighErrorRate BuildbeaconHighLatency BuildbeaconDeploymentUnavailable; do
  printf '%s' "$rules" | jq -e --arg name "$rule" '.data.groups[].rules[] | select(.name == $name)' >/dev/null \
    || fail "alert rule $rule is not loaded"
done

echo "MONITORING PASSED: $up target(s) up, scraping build #$build, 4 application rules loaded"
