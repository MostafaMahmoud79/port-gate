// The storage clock is the product's arithmetic, so it is tested directly:
// free days first, then a daily rate that depends on the box, with the
// multipliers for dangerous goods and out-of-gauge boxes on top.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed, storageCharge, containerInvoice, vesselInvoice, DAY_MS, type Tariff } from '../server/yard.ts';

const tariff: Tariff = {
  yardId: 'ALX-DEKHEILA',
  yardName: { ar: 'ساحة الدخيلة', en: 'El Dekheila yard' },
  currency: 'USD',
  freeDays: 5,
  rate20: 10,
  rate40: 20,
  dgMultiplier: 2,
  oogMultiplier: 1.5,
  source: { ar: '', en: '' },
  updatedAt: new Date(0).toISOString(),
  updatedBy: 'test'
};

const box = (over: Partial<Parameters<typeof storageCharge>[0]>) => ({
  id: 'CT-1', number: 'MSCU1234567', isoType: '42G1', size: 40 as const,
  line: { ar: 'MSC', en: 'MSC' }, blNo: 'BL1', acid: null, customer: { ar: 'c', en: 'c' },
  vesselId: null, status: 'in_yard' as const, position: null, dg: false, oog: false,
  grossKg: 20000, sealNo: 'S1', condition: 'good' as const, damageNote: null,
  dischargedAt: new Date(Date.UTC(2026, 11, 1, 6)).toISOString(),
  gateOutAt: null, releasedTo: null, invoiceNo: null, photos: [], updatedAt: new Date(0).toISOString(),
  ...over
});

test('the first five days are free and the sixth is charged', () => {
  const start = Date.UTC(2026, 11, 1, 6);
  const inside = storageCharge(box({}), tariff, start + 5 * DAY_MS);
  assert.equal(inside.days, 5);
  assert.equal(inside.billableDays, 0);
  assert.equal(inside.amount, 0);

  const sixth = storageCharge(box({}), tariff, start + 6 * DAY_MS);
  assert.equal(sixth.days, 6);
  assert.equal(sixth.billableDays, 1);
  assert.equal(sixth.amount, 20);
});

test('a 20ft box pays half a 40ft box', () => {
  const start = Date.UTC(2026, 11, 1, 6);
  const at = start + 12 * DAY_MS;
  const forty = storageCharge(box({}), tariff, at);
  const twenty = storageCharge(box({ size: 20 }), tariff, at);
  assert.equal(forty.amount, 7 * 20);
  assert.equal(twenty.amount, 7 * 10);
});

test('dangerous goods double the rate and out of gauge adds its own multiple', () => {
  const at = Date.UTC(2026, 11, 1, 6) + 8 * DAY_MS;
  const dg = storageCharge(box({ dg: true }), tariff, at);
  assert.equal(dg.rate, 40);
  assert.equal(dg.amount, 3 * 40);

  const both = storageCharge(box({ dg: true, oog: true }), tariff, at);
  assert.equal(both.multiplier, 3);
  assert.equal(both.rate, 60);
});

test('a box that left the yard stops ticking at the day it left', () => {
  const start = Date.UTC(2026, 11, 1, 6);
  const out = new Date(start + 9 * DAY_MS).toISOString();
  const later = start + 30 * DAY_MS;
  const stopped = storageCharge(box({ gateOutAt: out, status: 'delivered' }), tariff, later);
  assert.equal(stopped.days, 9);
  assert.equal(stopped.running, false);
  assert.equal(stopped.amount, 4 * 20);
});

test('the invoice lists exactly the days that were charged', () => {
  const at = Date.UTC(2026, 11, 1, 6) + 8 * DAY_MS;
  const invoice = containerInvoice(box({}), tariff, at);
  assert.equal(invoice.lines.length, 3);
  assert.equal(invoice.total, 60);
  assert.ok(invoice.lines.every((line) => line.amount === 20));
});

test('the vessel invoice adds up its own services only', () => {
  const vessel = {
    id: 'VS-1', name: 'MSC ALEXANDRIA', voyage: 'XA1', callNo: 'C1',
    agent: { ar: 'a', en: 'a' }, berth: 'B1', eta: new Date(0).toISOString(),
    ata: null, atd: null, status: 'expected' as const, updatedAt: new Date(0).toISOString(),
    imo: '1', mmsi: '2', callSign: 'C', flag: { ar: 'f', en: 'f' }, flagCode: 'DE',
    originCountry: { ar: 'c', en: 'c' }, destCountry: { ar: 'd', en: 'd' }, transitCountries: [],
    type: { ar: 't', en: 't' },
    gt: 1, dwt: 1, owner: { ar: 'o', en: 'o' }, operator: { ar: 'o', en: 'o' },
    origin: { ar: 'p', en: 'p' }, lastPort: { ar: 'p', en: 'p' }, nextPort: { ar: 'p', en: 'p' },
    draftM: 1, headingDeg: 90, distanceNm: 10, speedKn: 10, simulated: true
  };
  const services = [
    { id: 'S1', vesselId: 'VS-1', kind: 'pilotage' as const, provider: { ar: 'p', en: 'p' }, staffId: null, qty: 1, unitPrice: 1850, currency: 'USD' as const, at: new Date(0).toISOString(), note: null },
    { id: 'S2', vesselId: 'VS-1', kind: 'towage' as const, provider: { ar: 't', en: 't' }, staffId: null, qty: 2, unitPrice: 900, currency: 'USD' as const, at: new Date(0).toISOString(), note: null },
    { id: 'S3', vesselId: 'VS-9', kind: 'other' as const, provider: { ar: 'x', en: 'x' }, staffId: null, qty: 1, unitPrice: 500, currency: 'USD' as const, at: new Date(0).toISOString(), note: null }
  ];
  const invoice = vesselInvoice(vessel, services);
  assert.equal(invoice.lines.length, 2);
  assert.equal(invoice.total, 1850 + 1800);
});

test('the seed is stable, so a reset gives the same yard', () => {
  const a = buildSeed(Date.UTC(2026, 11, 17, 12));
  const b = buildSeed(Date.UTC(2026, 11, 17, 12));
  assert.equal(a.containers.length, b.containers.length);
  assert.equal(a.containers[0]?.number, b.containers[0]?.number);
  assert.ok(a.containers.length > 50);
  assert.ok(a.moves.length >= a.containers.length);
  assert.ok(a.staff.length >= 20);
});
