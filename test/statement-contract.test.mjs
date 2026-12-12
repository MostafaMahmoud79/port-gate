import assert from 'node:assert/strict';
import { test } from 'node:test';

// Default to a real HTTP listener backed by a fresh in-memory demo process.
// BASE can point to an already running candidate for its post-deploy smoke check.
test('shared statements expose only billing fields and accept only statement links', async (t) => {
  let base = process.env.BASE;
  if (!base) {
    process.env.VERCEL = '1';
    const { default: app } = await import('../server/index.js');
    const server = app.listen(0, '127.0.0.1');
    t.after(() => new Promise((resolve) => server.close(resolve)));
    if (!server.listening) await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    base = 'http://127.0.0.1:' + address.port;
  }
  const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'guard@portgate.demo',password:'gate2026'})});
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const headers={cookie};
  const profile=await (await fetch(base+'/api/auth/me',{headers})).json();
  assert.equal(profile.user.phone,'01000000000');
  const list=await (await fetch(base+'/api/bookings?status=permitted&pageSize=50',{headers})).json();
  const b=list.bookings.find(row=>row.statementUrl && row.checkin?.decisionNote) ?? list.bookings.find(row=>row.statementUrl);
  assert.ok(b);
  const statement=b.statementUrl.split('/').at(-1);
  const trip=b.passUrl.split('/').at(-1);
  assert.notEqual(trip,statement);
  const r=await fetch(base+'/api/public/statement/'+statement);
  assert.equal(r.status,200);
  assert.equal(r.headers.get('cache-control'),'no-store');
  const data=await r.json();
  assert.deepEqual(Object.keys(data).sort(),['statement','trip']);
  assert.deepEqual(Object.keys(data.trip).sort(),['company','container','gate','plate','ref']);
  assert.deepEqual(Object.keys(data.trip.company).sort(),['ar','en']);
  assert.deepEqual(Object.keys(data.statement).sort(),['amount','arrivalAt','billableMinutes','graceMinutes','hours','issuedAt','minutes','permitAt','permitNo','rate']);
  assert.equal((await fetch(base+'/api/public/statement/'+trip)).status,404);
  assert.equal((await fetch(base+'/api/public/trip/'+statement)).status,404);
  const pass=await (await fetch(base+'/api/public/trip/'+trip)).json();
  assert.ok(pass.trip.timeline.every(entry=>!('by' in entry)&&!('note' in entry)));
  const html = await fetch(base + b.statementUrl);
  assert.equal(html.status, 200);
  assert.equal(html.headers.get('cache-control'), 'no-store');
  assert.equal(html.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(html.headers.get('x-robots-tag'), 'noindex, nofollow');
  const markup = await html.text();
  assert.ok(!markup.includes(statement), 'bearer token must not appear in share metadata');
  assert.equal((await fetch(base + '/api/trips/' + b.ref + '/statement')).status, 401);
});
