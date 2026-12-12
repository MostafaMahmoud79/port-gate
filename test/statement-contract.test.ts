import assert from 'node:assert/strict';
import { test } from 'node:test';
import { schema } from '../web/src/api-contracts.ts';

// Default to a real HTTP listener backed by a fresh in-memory demo process.
// BASE can point to an already running candidate for its post-deploy smoke check.
test('shared statements expose only billing fields and accept only statement links', async (t) => {
  let base = process.env.BASE;
  if (!base) {
    process.env.VERCEL = '1';
    const { default: app } = await import('../server/index.ts');
    const server = app.listen(0, '127.0.0.1');
    t.after(() => new Promise((resolve) => server.close(resolve)));
    if (!server.listening) await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    base = 'http://127.0.0.1:' + address.port;
  }
  const login = await fetch(base + '/api/auth/login', { method:'POST', headers: {'content-type':'application/json'}, body: JSON.stringify({email:'guard@portgate.demo',password:'gate2026'}) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const headers = { cookie };
  const get = (object: unknown, key: string): unknown => object && typeof object === 'object' ? Object.getOwnPropertyDescriptor(object, key)?.value : undefined;
  const keys = (object: unknown) => { assert.ok(object && typeof object === 'object'); return Object.keys(object).sort(); };
  const profile: unknown = await (await fetch(base + '/api/auth/me', { headers })).json();
  assert.equal(get(get(profile, 'user'), 'phone'), '01000000000');
  const payload: unknown = await (await fetch(base + '/api/bookings?status=permitted&pageSize=50', { headers })).json();
  const rows = get(payload, 'bookings');
  assert.ok(Array.isArray(rows));
  const booking: unknown = rows.find((row: unknown) => typeof get(row, 'statementUrl') === 'string');
  const statementUrl = get(booking, 'statementUrl');
  const passUrl = get(booking, 'passUrl');
  const ref = get(booking, 'ref');
  assert.ok(typeof statementUrl === 'string' && typeof passUrl === 'string' && typeof ref === 'string');
  const statement = statementUrl.split('/').at(-1);
  const trip = passUrl.split('/').at(-1);
  assert.ok(statement && trip);
  assert.notEqual(trip, statement);
  const response = await fetch(base + '/api/public/statement/' + statement);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  const data: unknown = await response.json();
  assert.deepEqual(keys(data), ['statement','trip']);
  assert.deepEqual(keys(get(data, 'trip')), ['company','container','gate','plate','ref']);
  assert.deepEqual(keys(get(get(data, 'trip'), 'company')), ['ar','en']);
  assert.deepEqual(keys(get(data, 'statement')), ['amount','arrivalAt','billableMinutes','graceMinutes','issuedAt','minutes','permitAt','permitNo','rate']);
  assert.equal((await fetch(base + '/api/public/statement/' + trip)).status, 404);
  assert.equal((await fetch(base + '/api/public/trip/' + statement)).status, 404);
  const pass: unknown = await (await fetch(base + '/api/public/trip/' + trip)).json();
  const timeline = get(get(pass, 'trip'), 'timeline');
  assert.ok(Array.isArray(timeline));
  assert.ok(timeline.every((entry: unknown) => !keys(entry).includes('by') && !keys(entry).includes('note')));
  const html = await fetch(base + statementUrl);
  assert.equal(html.status, 200);
  assert.equal(html.headers.get('cache-control'), 'no-store');
  assert.equal(html.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(html.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.ok(!(await html.text()).includes(statement));
  assert.equal((await fetch(base + '/api/trips/' + ref + '/statement')).status, 401);

  // This changes a booking, so only run against this test's isolated server.
  if (!process.env.BASE) {
    const expected = schema.bookings(await (await fetch(base + '/api/bookings?status=expected&pageSize=50', { headers })).json());
    const truck = expected.bookings.find((row) => row.cargoReleased && Date.parse(row.appointmentWindow.to) > Date.now());
    assert.ok(truck && truck.sealNo);
    assert.equal(truck.statementUrl, undefined);
    const request = { plate: truck.plate, container: truck.container, driverId: truck.driverId, weightKg: truck.expectedWeightKg, sealNo: truck.sealNo };
    const arrived = await fetch(base + '/api/bookings/' + truck.id + '/checkin', {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(request),
    });
    assert.equal(arrived.status, 200);
    const { checkin, verdict } = schema.checkin(await arrived.json());
    assert.equal(verdict, 'ok');
    const issued = await fetch(base + '/api/checkins/' + checkin.id + '/permit', { method: 'POST', headers });
    assert.equal(issued.status, 200);
    const permit = schema.permit(await issued.json());
    assert.ok(permit.booking.statementUrl?.startsWith('/statement/v1.'));
    const shared = await fetch(base + '/api/public' + permit.booking.statementUrl);
    assert.equal(shared.status, 200);
    const bill = schema.publicStatement(await shared.json());
    assert.equal(bill.trip.ref, truck.ref);
    assert.equal(bill.statement.permitNo, permit.checkin.permitNo);
  }

});
