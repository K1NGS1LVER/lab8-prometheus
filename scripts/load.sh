#!/bin/sh
# Small traffic generator, used to give the dashboards something to draw.
#
# Usage: scripts/load.sh [base-url] [seconds]
#
# 404s are deliberate: the status breakdown panel should show both 200s and 404s, and a
# dashboard that only ever sees 200 is not evidence of anything.
set -eu

base="${1:-http://localhost:30081}"
seconds="${2:-120}"
end=$(( $(date +%s) + seconds ))

echo "generating traffic against $base for ${seconds}s"
while [ "$(date +%s)" -lt "$end" ]; do
  curl -fsS -o /dev/null --max-time 2 "$base/" || true
  curl -fsS -o /dev/null --max-time 2 "$base/api/info" || true
  curl -fsS -o /dev/null --max-time 2 "$base/healthz" || true
  curl -s -o /dev/null --max-time 2 "$base/api/does-not-exist" || true
  sleep 0.25
done
echo "traffic generator finished"
