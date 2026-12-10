import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, normalizePlate, suggestReason, waiting, WAITING_GRACE_MIN } from '../server/checks.js';
import { hashPassword, verifyPassword, signToken, verifyToken, sniffType, safeFilename } from '../server/security.js';
import * as audit from '../server/audit.js';
import { buildCustomsFile, standing, receiveDoc, releaseFile } from '../server/customs.js';

const booking = {
  ref: 'BK-9001',
  plate: 'ر س ص 9928',
  container: 'MSCU4183729',
  driverId: '29100000009503',
  expectedWeightKg: 22000,
  hourlyRate: 850,
  cargoReleased: false,
  appointmentWindow: {
    from: new Date(Date.now() - 20 * 60000).toISOString(),
    to: new Date(Date.now() + 10 * 60000).toISOString()
  },
  expectedArrival: new Date().toISOString()
};

const good = { plate: 'ر س ص 9928', container: 'mscu4183729', driverId: '29100000009503', weightKg: 22000 };

test('plate comparison ignores spacing, case and Arabic letter variants', () => {
  assert.equal(normalizePlate('ر س ص ٩٩٢٨'), normalizePlate('ر س ص 9928'));
  const result = evaluate(booking, { ...good, plate: 'ر س ص ٩٩٢٨' });
  assert.equal(result.checks.find((c) => c.key === 'plate').ok, true);
});

test('weight tolerance is exactly five percent', () => {
  const inside = evaluate(booking, { ...good, weightKg: 23100 });
  assert.equal(inside.checks.find((c) => c.key === 'weight').ok, true);
  const outside = evaluate(booking, { ...good, weightKg: 23101 });
  assert.equal(outside.checks.find((c) => c.key === 'weight').ok, false);
  assert.equal(outside.verdict, 'mismatch');
});

test('a wrong driver id fails and suggests the driver reason', () => {
  const result = evaluate(booking, { ...good, driverId: '29100000000000' });
  assert.equal(result.verdict, 'mismatch');
  assert.equal(suggestReason(result.failed), 'driver_mismatch');
});

test('arriving after the window grace is a timing failure', () => {
  const late = { ...booking, appointmentWindow: { from: booking.appointmentWindow.from, to: new Date(Date.now() - 45 * 60000).toISOString() } };
  const result = evaluate(late, good);
  assert.equal(result.checks.find((c) => c.key === 'window').ok, false);
  assert.equal(suggestReason(result.failed), 'outside_window');
});

test('waiting money is billed after the grace period only', () => {
  const checkin = { at: new Date(Date.now() - 52 * 60000).toISOString(), permitAt: new Date().toISOString() };
  const w = waiting(booking, checkin);
  assert.equal(w.minutes, 52);
  assert.equal(w.billableMinutes, 52 - WAITING_GRACE_MIN);
  assert.equal(w.amount, Math.round((22 / 60) * 850 * 100) / 100);
  assert.equal(waiting(booking, null).amount, 0);
});

test('passwords hash with scrypt and verify in constant time', () => {
  const hash = hashPassword('gate2026');
  assert.match(hash, /^scrypt\$16384\$8\$1\$/);
  assert.equal(verifyPassword('gate2026', hash), true);
  assert.equal(verifyPassword('gate2027', hash), false);
  assert.notEqual(hashPassword('gate2026'), hashPassword('gate2026'), 'salt must differ per hash');
});

test('signed trip tokens reject tampering, wrong secrets and expiry', () => {
  const token = signToken({ r: 'BK-1049', k: 'trip' }, 'secret-a', 60);
  assert.equal(verifyToken(token, 'secret-a').r, 'BK-1049');
  assert.equal(verifyToken(token, 'secret-b'), null);
  const [v, body, sig] = token.split('.');
  const flipped = (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1);
  assert.equal(verifyToken([v, body, flipped].join('.'), 'secret-a'), null);
  assert.equal(verifyToken(signToken({ r: 'x' }, 'secret-a', -5), 'secret-a'), null);
});

test('uploads are identified by their bytes', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const pdf = Buffer.from('%PDF-1.7\n0000', 'ascii');
  const text = Buffer.from('just some text pretending to be an image', 'ascii');
  assert.equal(sniffType(png), 'image/png');
  assert.equal(sniffType(jpeg), 'image/jpeg');
  assert.equal(sniffType(pdf), 'application/pdf');
  assert.equal(sniffType(text), null);
  assert.equal(safeFilename('../../etc/passwd'), 'passwd');
});

test('the audit chain notices an edited record', () => {
  audit.reset([{ actor: 'supervisor', action: 'exception_approved', subject: 'BK-1', detail: { note: 'ok' } }]);
  audit.append({ actor: 'supervisor', action: 'exception_rejected', subject: 'BK-2', detail: { note: 'no' } });
  assert.equal(audit.verify().ok, true);
  audit.tamper(1, { detail: { note: 'changed after the fact' } });
  const broken = audit.verify();
  assert.equal(broken.ok, false);
  assert.equal(broken.brokenAt, 1);
});

test('a customs file cannot be released with an outstanding document', () => {
  const file = buildCustomsFile(booking, 1, new Date());
  const before = standing(file);
  assert.equal(before.released, false);
  assert.ok(before.missingDocs.includes('origin'));
  assert.equal(releaseFile(file, 'supervisor').error, 'file_not_ready');
  receiveDoc(file, 'origin', 'supervisor');
  const after = standing(file);
  assert.equal(after.canRelease, true);
  assert.equal(releaseFile(file, 'supervisor').ok, true);
  assert.equal(standing(file).released, true);
  assert.equal(releaseFile(file, 'supervisor').error, 'already_released');
});
