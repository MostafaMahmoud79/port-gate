#!/bin/bash
# what the live deployment is running right now
curl -s -c /tmp/lc -X POST -H 'content-type: application/json' \
  -d '{"email":"manager@yard.demo","password":"yard2026"}' \
  https://port-gate-five.vercel.app/api/auth/login -o /dev/null
curl -s -b /tmp/lc "https://port-gate-five.vercel.app/api/audit?limit=1" > /tmp/live-a.json
python3 - <<'PY'
import json
d = json.load(open('/tmp/live-a.json'))
print('chain', d.get('chain'))
PY
curl -s https://port-gate-five.vercel.app/ | grep -o '/assets/index-[^"]*\.js' | head -1
