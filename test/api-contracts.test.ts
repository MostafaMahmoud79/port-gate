import assert from 'node:assert/strict';
import { test } from 'node:test';
import { schema } from '../web/src/api-contracts.ts';
import { parseNotifications, parseRegistry, parseUsers, parseWeighbridge } from '../web/src/api-directory.ts';

const endpoints = [
  ['/api/auth/me', schema.me], ['/api/bookings', schema.bookings], ['/api/bookings/suggest', schema.suggest],
  ['/api/profile', schema.profile], ['/api/notifications', parseNotifications], ['/api/registry', parseRegistry],
  ['/api/users', parseUsers], ['/api/weighbridge', parseWeighbridge], ['/api/dashboard', schema.dashboard],
  ['/api/analytics', schema.analytics], ['/api/queue', schema.queue], ['/api/appointments', schema.appointments],
  ['/api/exceptions', schema.exceptions], ['/api/audit', schema.audit], ['/api/customs', schema.customs],
  ['/api/escalations', schema.escalations], ['/api/reports', schema.reports], ['/api/docs/config', schema.docsConfig],
] as const;

test('the built client schemas accept live demo responses and reject malformed shapes', async (t) => {
  process.env.VERCEL = '1';
  const { default: app } = await import('../server/index.ts');
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  if (!server.listening) await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const login = async (role: string) => {
    const response = await fetch(base + '/api/auth/login', {method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify({email: `${role}@portgate.demo`,password:'gate2026'})});
    assert.equal(response.status, 200);
    const data: unknown = await response.json();
    assert.equal(schema.login(data).user.role, role);
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    return {cookie};
  };
  const manager = await login('manager');
  for (const [path, decode] of endpoints) {
    const response = await fetch(base + path, {headers: manager});
    assert.equal(response.status, 200, path);
    const value: unknown = await response.json();
    assert.doesNotThrow(() => decode(value), path);
    assert.throws(() => decode({}), path + ' accepted an empty reply');
  }
  const bookings = schema.bookings(await (await fetch(base+'/api/bookings?status=permitted', {headers:manager})).json());
  const first = bookings.bookings[0];
  assert.ok(first?.statementUrl);
  const detail = await fetch(base + '/api/bookings/' + first.id, {headers: manager});
  assert.equal(detail.status, 200);
  assert.equal(schema.booking(await detail.json()).booking.ref, first.ref);
  assert.equal(schema.publicStatement(await (await fetch(base + '/api/public' + first.statementUrl)).json()).trip.ref, first.ref);
  const pass = await fetch(base + first.passUrl.replace('/pass/', '/api/public/trip/'));
  assert.equal(schema.publicTrip(await pass.json()).trip.ref, first.ref);
  const carrier = await login('carrier');
  assert.ok(schema.carrierSlots(await (await fetch(base + '/api/carrier/slots', {headers: carrier})).json()).gates.length);
  assert.ok(schema.carrierBookings(await (await fetch(base + '/api/carrier/bookings', {headers: carrier})).json()).bookings.length);
  const dispatch = schema.queueLink(await (await fetch(base + '/api/queue/link', {headers: carrier})).json());
  assert.equal(schema.publicQueue(await (await fetch(base + dispatch.url.replace('/now/', '/api/public/queue/'))).json()).company.en, dispatch.company.en);
});
