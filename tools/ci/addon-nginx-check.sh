#!/bin/sh
# CI check of 3dash-addon/nginx.conf in the same Alpine nginx the add-on image installs.
# Run inside alpine:3.20 with the repository mounted at /src (see .github/workflows/ci.yml).
# Validates the syntax and the shared store rules: PIN check, writes, rate limits.
set -eu

apk add --no-cache nginx curl >/dev/null
cp /src/3dash-addon/nginx.conf /etc/nginx/http.d/default.conf
PIN=ci-check-pin-42
# Same form as run.sh writes: a regular expression, so the PIN is case-sensitive.
echo "\"~^${PIN}\$\" 1;" > /etc/nginx/hometwin-pin.map
mkdir -p /config/shared/objects /config/shared-tmp /var/www/html /run/nginx
chown -R nginx:nginx /config/shared /config/shared-tmp
echo '<!doctype html><title>ci</title>' > /var/www/html/index.html
echo '{"build":"ci"}' > /var/www/html/version.json

nginx -t
nginx

BASE=http://127.0.0.1:8099
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
fail() { echo "FAIL: $*"; exit 1; }
expect() { [ "$1" = "$2" ] || fail "$3: expected $2, got $1"; echo "ok: $3 ($1)"; }

expect "$(status "$BASE/version.json")" 200 "version.json is served"
expect "$(status -X POST -H "X-HomeTwin-Pin: ${PIN}" "$BASE/shared/check-pin")" 204 "right PIN check"

# Writes with the right PIN and unlimited reads.
echo '{"revision":1}' > /tmp/state.json
code=$(status -X PUT -H "X-HomeTwin-Pin: ${PIN}" --data-binary @/tmp/state.json "$BASE/shared/state.json")
case "$code" in 201|204) echo "ok: write with right PIN ($code)";; *) fail "write with right PIN: got $code";; esac
i=0; while [ $i -lt 40 ]; do
  expect "$(status "$BASE/shared/state.json")" 200 "read $i" >/dev/null
  i=$((i + 1))
done
echo "ok: 40 reads without limit"

# A large write with a wrong PIN (only its case differs) must be refused by PIN, not by body size (else guessing is unlimited).
head -c 3000000 /dev/zero > /tmp/big.bin
expect "$(status -X PUT -H 'X-HomeTwin-Pin: CI-CHECK-PIN-42' --data-binary @/tmp/big.bin "$BASE/shared/model.glb")" 403 "large write with wrong PIN"
[ "$(cat /config/shared/state.json)" = '{"revision":1}' ] || fail "state.json changed by a refused write"

# Guessing: wrong PIN checks run into 429 within the burst.
codes=""
i=0; while [ $i -lt 10 ]; do
  codes="$codes $(status -X POST -H 'X-HomeTwin-Pin: wrong-pin' "$BASE/shared/check-pin")"
  i=$((i + 1))
done
echo "wrong PIN checks:$codes"
echo "$codes" | grep -q 403 || fail "wrong PIN never answered 403"
echo "$codes" | grep -q 429 || fail "wrong PIN checks were never limited"
expect "$(status -X PUT -H 'X-HomeTwin-Pin: wrong-pin' --data-binary @/tmp/state.json "$BASE/shared/state.json")" 429 "wrong PIN write after the budget is used"

# Reads stay available while the PIN budget is exhausted.
expect "$(status "$BASE/shared/state.json")" 200 "read during PIN lockout"
echo "nginx config check passed"
