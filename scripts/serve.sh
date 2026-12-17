#!/bin/bash
# start the demo server locally on 3100 with the demo database
cd "$(dirname "$0")/.." || exit 1
pkill -f 'node server/index.ts' >/dev/null 2>&1
sleep 1
setsid env PG_DATABASE_URL="$(cat /tmp/pgurl)" SUPABASE_SECRET_KEY="$(cat /tmp/sbkey)" PORT=3100 node server/index.ts > /tmp/srv.log 2>&1 &
sleep 7
tail -2 /tmp/srv.log
