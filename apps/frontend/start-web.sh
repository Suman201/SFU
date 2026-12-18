#!/bin/sh
set -eu
# The renderer listens only on loopback, on the fixed port used by the Nginx proxy.
export SEO_PORT=4000
su -s /bin/sh nginx -c 'exec node /opt/sapiovian/server/server.mjs' &
renderer=$!
nginx -g 'daemon off;' &
web=$!
shutdown() {
  kill -TERM "$renderer" "$web" 2>/dev/null || true
  wait || true
}
trap 'shutdown; exit 0' INT TERM QUIT
# If either process dies let the container manager restart the complete web tier.
wait -n || true
shutdown
exit 1
