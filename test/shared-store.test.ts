// The shared store is the one piece of the demo that two instances talk to at
// once, so its two promises are checked here: a write the app reports is
// already stored, and nothing from before a reset comes back.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

// A stand-in for Upstash's REST API: same paths, same shapes.
const data = new Map<string, string>();
const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);
  const op = parts[0];
  const key = decodeURIComponent(parts.slice(1).join('/'));
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    const send = (payload: unknown) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ result: payload }));
    };
    if (op === 'set') { data.set(key, body); return send('OK'); }
    if (op === 'del') { data.delete(key); return send(1); }
    if (op === 'incr') {
      const next = (Number(data.get(key)) || 0) + 1;
      data.set(key, String(next));
      return send(next);
    }
    if (op === 'get') { return send(data.get(key) ?? null); }
    if (op === 'keys') {
      const pattern = new RegExp('^' + key.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      return send([...data.keys()].filter((k) => pattern.test(k)));
    }
    res.writeHead(400, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'unsupported' }));
  });
});

type Store = typeof import('../server/store.ts');
let store: Store;
let base = '';

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  process.env.PG_KV_URL = base;
  process.env.PG_KV_TOKEN = 'test-token';
  // Imported after the environment is set: the store picks its backend on load.
  store = await import('../server/store.ts');
  await store.hydrate();
});

after(() => { server.close(); });

const keys = async (prefix: string): Promise<string[]> => {
  const res = await fetch(base + '/keys/' + prefix + '*');
  const payload = (await res.json()) as { result: string[] };
  return payload.result;
};

test('the seed is written to the shared store on the first boot', async () => {
  assert.ok((await keys('pg:booking:')).length > 0);
  assert.ok(await keys('pg:auditseq'));
});

test('two instances booking at the same moment get different numbers', async () => {
  const before = store.get().bookings.map((b) => b.ref);
  const [a, b] = await Promise.all([store.allocBookingNumbers(), store.allocBookingNumbers()]);
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.ref, b.ref);
  assert.equal(before.includes(a.ref), false);
  assert.equal(before.includes(b.ref), false);
});

test('a reported write is in the shared store when flushed resolves', async () => {
  const booking = store.get().bookings[0];
  assert.ok(booking);
  store.updateBooking(booking.id, { status: 'checked_in' });
  await store.flushed();
  const raw = await (await fetch(base + '/get/pg:booking:' + booking.id)).json() as { result: string };
  assert.equal((JSON.parse(raw.result) as { status: string }).status, 'checked_in');
});

test('reset drops the evidence photos of the demo it clears', async () => {
  const booking = store.get().bookings[0];
  assert.ok(booking);
  store.addAttachment({
    id: '11111111-1111-4111-8111-111111111111',
    bookingId: booking.id,
    stage: 'evidence',
    filename: 'evidence.png',
    mimeType: 'image/png',
    size: 68,
    uploadedBy: 'guard@portgate.demo',
    uploadedAt: new Date().toISOString()
  });
  await store.flushed();
  assert.equal((await keys('pg:attachment:')).length, 1);

  const { removed } = await store.reset();
  assert.equal(removed.length, 1);
  assert.equal(removed[0]?.filename, 'evidence.png');
  assert.equal((await keys('pg:attachment:')).length, 0);
  assert.equal(store.get().attachments.length, 0);
});

test('a record written before the last reset is dropped, not served', async () => {
  const ghost = {
    id: 'bk-999',
    ref: 'BK-9999',
    plate: 'GHO 999',
    status: 'expected',
    company: { ar: 'شبح', en: 'Ghost' },
    driver: { ar: 'شبح', en: 'Ghost' },
    container: 'TCLU0000077',
    cargo: { ar: 'حاويات', en: 'Containers' },
    expectedWeightKg: 1000,
    expectedArrival: new Date().toISOString(),
    appointmentWindow: { from: new Date().toISOString(), to: new Date().toISOString() },
    driverId: '29001010000000',
    cargoReleased: true,
    hourlyRate: 850,
    gate: 'G1',
    createdAt: new Date().toISOString(),
    shippingLine: { ar: 'x', en: 'x' },
    sealNo: 'SL-1',
    blNo: 'BL-1',
    dock: 'B1',
    truckType: { ar: 'تريلا', en: 'Trailer' },
    priority: 'normal',
    searchKey: 'ghost',
    // The epoch before the reset above: a request that was already in flight.
    _e: 0
  };
  await fetch(base + '/set/pg:booking:bk-999', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify(ghost)
  });
  await fetch(base + '/incr/pg:version', { method: 'POST' });

  await store.refreshIfStale();
  assert.equal(store.get().bookings.some((b) => b.id === 'bk-999'), false);
  assert.equal((await keys('pg:booking:bk-999')).length, 0);
});
