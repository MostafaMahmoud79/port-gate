#!/bin/bash
# The money slice, end to end: issue an invoice, pay part of it, read the balance.
B=http://127.0.0.1:3100
curl -s -c /tmp/mck -X POST -H 'content-type: application/json' \
  -d '{"email":"accountant@yard.demo","password":"yard2026"}' $B/api/auth/login -o /dev/null

echo "== issue CT-0001's invoice"
curl -s -b /tmp/mck -X POST $B/api/containers/CT-0001/invoice > /tmp/inv.json
python3 -c "
import json
d=json.load(open('/tmp/inv.json'))
i=d.get('invoice') or d
print({k:i.get(k) for k in ('id','no','total','currency','status','paid','balance')}, 'lines', len(i.get('lines') or []))
"

echo "== take 5 cash"
SID=$(curl -s -b /tmp/mck $B/api/staff | python3 -c "import json,sys; d=json.load(sys.stdin); s=[x for x in (d.get('staff') or d) if 'account' in json.dumps(x) or True][0]; print(s['id'])")
echo "staff $SID"
curl -s -b /tmp/mck -X POST -H 'content-type: application/json' \
  -d "{\"amount\":5,\"currency\":\"USD\",\"method\":\"cash\",\"receivedBy\":\"$SID\"}" \
  $B/api/invoices/inv-CT-0001/payments > /tmp/pay.json
python3 -c "
import json
d=json.load(open('/tmp/pay.json'))
print('payment', {k:(d.get('payment') or {}).get(k) for k in ('receiptNo','amount','currency','method','receivedByName')})
print('invoice', {k:(d.get('invoice') or {}).get(k) for k in ('no','total','paid','balance','status')})
"

echo "== the list and its totals"
curl -s -b /tmp/mck $B/api/invoices > /tmp/invs.json
python3 -c "
import json
d=json.load(open('/tmp/invs.json'))
print('totals', d.get('totals'))
print('rows', [(i['no'], i['total'], i['paid'], i['balance'], i['status']) for i in d.get('invoices', [])])
"

echo "== a payment bigger than the balance is refused"
curl -s -b /tmp/mck -X POST -H 'content-type: application/json' \
  -d "{\"amount\":9999,\"currency\":\"USD\",\"method\":\"cash\",\"receivedBy\":\"$SID\"}" \
  $B/api/invoices/inv-CT-0001/payments | head -c 200; echo
