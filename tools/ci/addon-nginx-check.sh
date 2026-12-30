#!/bin/sh
# CI check of the add-on in the base image it is built on, with the nginx, Node, bashio
# and wget that ship (see .github/workflows/ci.yml; the repository is mounted at /src).
# Starts the real run scripts against a stand-in for the Supervisor and checks the shared
# store rules (PIN, writes, rate limits, file types), headers, logs and the health check.
set -eu

ADDON=/src/3dash-addon
LOG=/tmp/addon.log
BASE=http://127.0.0.1:8099
PIN=ci-check-pin-42

status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
fail() { echo "FAIL: $*"; echo "--- add-on log"; cat "$LOG" 2>/dev/null || true; exit 1; }
expect() { [ "$1" = "$2" ] || fail "$3: expected $2, got $1"; echo "ok: $3 ($1)"; }
stored() { case "$1" in 201|204) echo "ok: $2 ($1)";; *) fail "$2: got $1";; esac; }
has() {
  curl -s -o /dev/null -D - "$BASE$1" | tr -d '\r' | grep -qi "^$2\$" || fail "$1 is sent without \"$2\""
  echo "ok: $1 has \"$2\""
}
wait_for() {
  i=0; until curl -s -o /dev/null "$1"; do
    i=$((i + 1)); [ $i -lt 30 ] || fail "$1 does not answer"
    sleep 1
  done
}

# The files the Dockerfile puts into the image.
apk add --no-cache nginx nodejs curl >/dev/null
nginx -v; echo "Node $(node --version)"
# The run scripts are started by s6 through this link (their first line).
[ -L /usr/bin/with-contenv ] || [ -e /usr/bin/with-contenv ] || fail "the base image has no s6 overlay"
cp "$ADDON/nginx.conf" /etc/nginx/http.d/default.conf
touch /etc/nginx/hometwin-pin.map
mkdir -p /opt/hometwin /var/www/html/assets
cp "$ADDON"/*.mjs /opt/hometwin/
echo '<!doctype html><title>ci</title>' > /var/www/html/index.html
echo '{"build":"ci"}' > /var/www/html/version.json
echo '//' > /var/www/html/sw.js
echo '//' > /var/www/html/assets/app.js
echo '<svg xmlns="http://www.w3.org/2000/svg"/>' > /var/www/html/favicon.svg

# The run scripts read the add-on options from the Supervisor.
cat > /tmp/supervisor.mjs <<'EOF'
import { readFileSync } from 'node:fs';
import http from 'node:http';
http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(`{"result":"ok","data":${readFileSync('/tmp/options.json', 'utf8')}}`);
}).listen(8199, '127.0.0.1');
EOF
echo '{}' > /tmp/options.json
node /tmp/supervisor.mjs &
wait_for http://127.0.0.1:8199/
export SUPERVISOR_API=http://127.0.0.1:8199 SUPERVISOR_TOKEN=ci

# Start on an empty config folder, except for the leftover of a cut off upload.
mkdir -p /config/shared-tmp
# The syntax check needs the upload folder, which run.sh creates before it starts nginx.
nginx -t
echo leftover > /config/shared-tmp/0000000001
start() { bashio "$ADDON/run.sh" > "$LOG" 2>&1 & SERVER=$!; wait_for "$BASE/version.json"; }
stop() { kill "$SERVER"; wait "$SERVER" || true; }

# Without a write_pin nobody may write, also not with bashio's word for "not set".
start
for pin in null ""; do
  expect "$(status -X PUT -H "X-HomeTwin-Pin: $pin" -d '{}' "$BASE/shared/state.json")" 403 "write without a configured PIN (\"$pin\")"
done
stop
rm -rf /tmp/.bashio
echo "{\"write_pin\":\"$PIN\"}" > /tmp/options.json
start
[ -z "$(ls -A /config/shared-tmp)" ] || fail "leftover upload was not removed"
echo "ok: leftover upload removed"

# The health check of the Dockerfile, before anything was published.
HEALTH=$(sed -n 's/^  CMD \[\(.*\)\]$/\1/p' "$ADDON/Dockerfile" | tr -d '",')
[ -n "$HEALTH" ] || fail "no health check in the Dockerfile"
$HEALTH || fail "health check with a running server"
echo "ok: health check without any data"
expect "$(status "$BASE/version.json")" 200 "version.json is served"
expect "$(status "$BASE/shared/state.json")" 404 "no shared version yet"
if grep -q 'state\.json' "$LOG"; then fail "a missing shared version fills the log"; fi
expect "$(status -X POST -H "X-HomeTwin-Pin: ${PIN}" "$BASE/shared/check-pin")" 204 "right PIN check"

# Writes with the right PIN and unlimited reads.
echo '{"revision":1}' > /tmp/state.json
stored "$(status -X PUT -H "X-HomeTwin-Pin: ${PIN}" --data-binary @/tmp/state.json "$BASE/shared/state.json")" "write with right PIN"
stored "$(status -X PUT -H "X-HomeTwin-Pin: ${PIN}" --data-binary @/tmp/state.json "$BASE/shared/model.glb")" "write of the model"
i=0; while [ $i -lt 40 ]; do
  expect "$(status "$BASE/shared/state.json")" 200 "read $i" >/dev/null
  i=$((i + 1))
done
echo "ok: 40 reads without limit"

# Objects are 3D files and pictures; nothing a browser would open as a page.
for type in glb gltf obj stl fbx jpg jpeg png webp; do
  stored "$(status -X PUT -H "X-HomeTwin-Pin: ${PIN}" --data-binary @/tmp/state.json "$BASE/shared/objects/ci-1.$type")" "object .$type"
done
for type in html svg js json xml; do
  expect "$(status -X PUT -H "X-HomeTwin-Pin: ${PIN}" --data-binary @/tmp/state.json "$BASE/shared/objects/ci-1.$type")" 404 "refused object .$type"
  echo '<script></script>' > "/config/shared/objects/old.$type"
  expect "$(status "$BASE/shared/objects/old.$type")" 404 "existing object .$type is not served"
done

# Types and headers. An add_header in a location drops the inherited ones, so check each.
for path in / /favicon.svg /assets/app.js /sw.js /version.json /shared/state.json /shared/model.glb /shared/objects/ci-1.obj; do
  has "$path" "X-Content-Type-Options: nosniff"
done
has / "Cache-Control: no-cache"
has /sw.js "Cache-Control: no-cache"
has /version.json "Cache-Control: no-store"
has /shared/state.json "Cache-Control: no-cache"
has /assets/app.js "Cache-Control: public, immutable"
has /assets/app.js "Content-Type: application/javascript"
has /favicon.svg "Content-Type: image/svg+xml"
has /shared/state.json "Content-Type: application/json"
has /shared/model.glb "Content-Type: model/gltf-binary"
has /shared/objects/ci-1.obj "Content-Type: application/octet-stream"
has /shared/objects/ci-1.png "Content-Type: image/png"

# Errors reach the add-on log, tokens never do: every one of these requests is an error.
SECRET=ci-secret-token
expect "$(status -X POST "$BASE/shared/state.json")" 403 "refused method"
grep -q 'access forbidden by rule.*POST /shared/state\.json' "$LOG" || fail "web server errors do not reach the add-on log"
for path in /ha-camera/camera.test /ha-media/media_player.test_tv /api/immich/image /api/kalo/status; do
  expect "$(status -X POST "$BASE$path?token=$SECRET")" 403 "refused method for $path"
done
expect "$(status -X PUT -d '' "$BASE/api/calendar/add?token=$SECRET")" 403 "refused method for /api/calendar/add"
expect "$(status "$BASE/api/calendar/add?token=$SECRET")" 502 "calendar service not started yet"
if grep -rq "$SECRET" "$LOG" /var/log/nginx; then fail "a token was logged"; fi
if [ -s /var/log/nginx/access.log ]; then fail "requests are logged"; fi
echo "ok: errors are logged, tokens and requests are not"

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

# Guessing through writes: once the budget is used up, the right PIN gets 429 as well, so
# the answer no longer tells which one is right. One write per second comes back, so one of
# the five may still pass.
i=0; code=403
while [ "$code" = 403 ] && [ $i -lt 400 ]; do
  code=$(status -X PUT -H 'X-HomeTwin-Pin: wrong-pin' --data-binary @/tmp/state.json "$BASE/shared/state.json")
  i=$((i + 1))
done
expect "$code" 429 "wrong PIN write number $i"
codes=""
for n in 1 2 3 4 5; do
  codes="$codes $(status -X PUT -H "X-HomeTwin-Pin: ${PIN}" --data-binary @/tmp/state.json "$BASE/shared/state.json")"
done
echo "right PIN writes after that:$codes"
echo "$codes" | grep -q 429 || fail "the right PIN can still be told from wrong ones"

# Reads stay available while both budgets are exhausted.
expect "$(status "$BASE/shared/state.json")" 200 "read during PIN lockout"

# The three services with the Node of the image: started by their run scripts, then their tests.
for service in calendar immich kalo; do bashio "$ADDON/$service-api-run.sh" >> "$LOG" 2>&1 & done
for port in 8100 8101 8102; do wait_for "http://127.0.0.1:$port/"; done
expect "$(status "$BASE/api/calendar")" 503 "calendar API without a token is off"
expect "$(status "$BASE/api/immich/status")" 401 "photo bridge asks for a login"
expect "$(status "$BASE/api/kalo/status")" 401 "KALO bridge asks for a login"
(cd /src && node --test --test-reporter=dot tools/calendar-api.test.mjs tools/immich-api.test.mjs tools/kalo-api.test.mjs)

# A server that does not answer is reported.
stop
if $HEALTH 2>/dev/null; then fail "health check without a server"; fi
echo "ok: health check fails without a server"
echo "add-on check passed"
