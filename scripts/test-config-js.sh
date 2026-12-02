#!/bin/sh
# Image test for /config.js (fail-closed runtime config).
#
#   scripts/test-config-js.sh [image]
#
# Builds the image (unless one is given), then runs it twice:
#   1. with no CLOISTR_* env: /config.js must contain no production host,
#      so a misconfigured deployment fails visibly instead of using production;
#   2. with every CLOISTR_* set: /config.js must carry exactly those values.
# Needs docker and curl. Exits non-zero on the first failure.
set -eu

IMAGE=${1:-}
if [ -z "$IMAGE" ]; then
  IMAGE=cloistr-me-ui:config-js-test
  docker build -q -t "$IMAGE" "$(dirname "$0")/.." >/dev/null
fi

A=me-ui-cfg-unset-$$
B=me-ui-cfg-set-$$
cleanup() { docker rm -f "$A" "$B" >/dev/null 2>&1 || true; }
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

fetch() { # port -> body of /config.js, waiting for nginx to come up
  i=0
  while [ $i -lt 30 ]; do
    if body=$(curl -fsS "http://127.0.0.1:$1/config.js" 2>/dev/null); then
      printf '%s' "$body"
      return 0
    fi
    i=$((i + 1))
    sleep 0.5
  done
  return 1
}

# Docker picks free host ports; read them back after start.
docker run -d --name "$A" -p 127.0.0.1::8080 "$IMAGE" >/dev/null
docker run -d --name "$B" -p 127.0.0.1::8080 \
  -e CLOISTR_RELAY_URL=wss://relay.env.example.test \
  -e CLOISTR_SIGNER_URL=https://signer.env.example.test \
  -e CLOISTR_BLOSSOM_URL=https://files.env.example.test \
  -e CLOISTR_DISCOVERY_URL=https://discover.env.example.test \
  -e CLOISTR_APP_URL=https://me.env.example.test \
  -e CLOISTR_ENVIRONMENT=envtest \
  -e CLOISTR_NIP05_DOMAIN=names.env.example.test \
  "$IMAGE" >/dev/null
PORT_A=$(docker port "$A" 8080/tcp | head -1 | sed 's/.*://')
PORT_B=$(docker port "$B" 8080/tcp | head -1 | sed 's/.*://')

unset_body=$(fetch "$PORT_A") || fail "unconfigured container never served /config.js"
echo "unconfigured: $unset_body"
case "$unset_body" in
  *cloistr.xyz*) fail "unconfigured /config.js contains a production host" ;;
esac
case "$unset_body" in
  *'${CLOISTR_'*) fail "unconfigured /config.js has an unsubstituted placeholder" ;;
esac
case "$unset_body" in
  'window.__CLOISTR_CONFIG__='*) ;;
  *) fail "unconfigured /config.js is not the runtime config" ;;
esac

set_body=$(fetch "$PORT_B") || fail "configured container never served /config.js"
echo "configured:   $set_body"
for want in \
  '"relayUrl":"wss://relay.env.example.test"' \
  '"signerUrl":"https://signer.env.example.test"' \
  '"blossomUrl":"https://files.env.example.test"' \
  '"discoveryUrl":"https://discover.env.example.test"' \
  '"appUrl":"https://me.env.example.test"' \
  '"environment":"envtest"' \
  '"nip05Domain":"names.env.example.test"'; do
  case "$set_body" in
    *"$want"*) ;;
    *) fail "configured /config.js is missing $want" ;;
  esac
done

echo "PASS: /config.js fails closed and carries configured values"
