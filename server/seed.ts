// بيانات تجريبية واقعية — مولدة عند تشغيل السيرفر بتاريخ اليوم
import type { Booking, Checkin, Status } from './domain.ts';
import type { Check } from './checks.ts';
import type { AuditInput } from './audit.ts';
import { buildCustomsFile } from './customs.ts';
import { DEMO_CARRIER, demoDriverId } from './fixtures.ts';
const LETTERS: Readonly<Record<string, number>> = { A:10,B:12,C:13,D:14,E:15,F:16,G:17,H:18,I:19,J:20,K:21,L:23,M:24,N:25,O:26,P:27,Q:28,R:29,S:30,T:31,U:32,V:34,W:35,X:36,Y:37,Z:38 };

export function containerCheckDigit(body: string) {
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = body[i];
    const v = ch === undefined ? undefined : /[0-9]/.test(ch) ? Number(ch) : LETTERS[ch];
    if (v === undefined) return '';
    sum += v * Math.pow(2, i);
  }
  return String(sum % 11 % 10);
}
export function containerNumber(prefix: string, digits6: string) {
  const body = prefix + digits6;
  return body + containerCheckDigit(body);
}

const fixtureNo = (i: number) => String(i + 1).padStart(2, '0');
const COMPANIES = Array.from({ length: 10 }, (_, i) => i === 5 ? DEMO_CARRIER :
  { ar: 'الناقل التجريبي ' + fixtureNo(i), en: 'Demo Carrier ' + fixtureNo(i) });
const DRIVERS = Array.from({ length: 20 }, (_, i) =>
  ({ ar: 'سائق تجريبي ' + fixtureNo(i), en: 'Demo Driver ' + fixtureNo(i) }));
const PLATES = Array.from({ length: 20 }, (_, i) => 'DEMO ' + String(i + 1).padStart(4, '0'));

const CARGO = [
  { ar: 'حاويات وارد', en: 'Inbound containers' },
  { ar: 'بضائع عامة', en: 'General cargo' },
  { ar: 'بضائع مبردة', en: 'Refrigerated cargo' },
  { ar: 'مواد بناء', en: 'Building materials' },
  { ar: 'لفائف صلب', en: 'Steel coils' },
  { ar: 'مواد غذائية', en: 'Foodstuff' }
];

// One container is one box: it cannot stand at the gate three times in a day.
// The seed used to recycle twenty numbers across forty-odd bookings, which read
// as data that had never been looked at. Each booking gets its own valid ISO
// 6346 number now, still deterministic.
function containerFor(i: number) {
  const prefix = 'TSTU';
  const digits = String(100000 + ((i * 7919) % 899999)).slice(-6);
  const body = prefix + digits;
  return body + containerCheckDigit(body);
}

const WEIGHTS = [18400, 22600, 12750, 24800, 15900, 21200, 27600, 13300, 19850, 24100,
                 16700, 25800, 14100, 22350, 17900, 26400, 11600, 20700, 23500, 15250];

const REASON_KEYS = ['overweight', 'plate_mismatch', 'container_mismatch', 'missing_doc'];

function pick<T>(entries: readonly T[], index: number): T {
  const value = entries[index % entries.length];
  if (value === undefined) throw new Error('Missing demo fixture');
  return value;
}

type Spec = [number, Status | 'approved', number?, number?, {reason?: string; note?: string; plateDelta?: boolean; containerDelta?: boolean; driverDelta?: boolean}?];
const SPEC: Spec[] = [
  [-320, 'rejected', 0.14, 62, { reason: 'overweight', note: 'زيادة 14% عن الوزن المصرح، العربية رجعت للمستودع' }],
  [-300, 'approved', 0.08, 45, { reason: 'overweight', note: 'زيادة 8% معتمدة من الشاحن قبل الوصول' }],
  [-260, 'permitted', 0.004, 6],
  [-235, 'permitted', -0.006, 12],
  [-210, 'permitted', 0.003, 51],
  [-185, 'permitted', -0.004, 9],
  [-160, 'permitted', 0.005, 34],
  [-135, 'permitted', -0.003, 15],
  [-110, 'permitted', 0.002, 44],
  [-95, 'exception', 0.11, 8, { reason: 'overweight' }],
  [-80, 'permitted', 0.004, 21],
  [-70, 'exception', 0.0, 18, { reason: 'plate_mismatch', plateDelta: true }],
  [-50, 'permitted', -0.002, 5],
  [-12, 'expected'],
  [8, 'expected'],
  [25, 'expected'],
  [45, 'expected'],
  [70, 'expected'],
  [95, 'expected'],
  [130, 'expected']
];


// A second wave of the shift: more trucks, more outcomes, still deterministic.
const EXTRA: Spec[] = [
  [-540, 'permitted', 0.003, 11],
  [-510, 'permitted', -0.007, 26],
  [-480, 'rejected', 0.0, 15, { reason: 'missing_doc', note: 'بوليصة الشحن مش مع السواق، رجع للمكتب يجيبها' }],
  [-450, 'permitted', 0.006, 58],
  [-420, 'permitted', -0.002, 4],
  [-390, 'permitted', 0.004, 37],
  [-360, 'permitted', 0.0, 9],
  [-330, 'exception', 0.09, 12, { reason: 'overweight' }],
  [-290, 'permitted', 0.002, 47],
  [-255, 'permitted', -0.005, 19],
  [-225, 'permitted', 0.003, 31],
  [-200, 'exception', 0.0, 22, { reason: 'driver_mismatch', driverDelta: true }],
  [-170, 'permitted', 0.004, 63],
  [-145, 'permitted', -0.003, 13],
  [-120, 'approved', 0.07, 40, { reason: 'overweight', note: 'الشاحن وافق على فرق 7% قبل الوصول' }],
  [-60, 'exception', 0.0, 35, { reason: 'outside_window' }],
  [-30, 'permitted', 0.005, 8],
  [5, 'expected'],
  [20, 'expected'],
  [40, 'expected'],
  [60, 'expected'],
  [85, 'expected'],
  [110, 'expected'],
  [150, 'expected'],
  [185, 'expected'],
  // Two that never turned up: past their window, still "expected", so the
  // supervisor's escalation list has something real to clear.
  [-95, 'expected'],
  [-140, 'expected']
];

const LINES = Array.from({ length: 6 }, (_, i) => ({ ar: 'خط ملاحي تجريبي ' + fixtureNo(i), en: 'Demo Shipping Line ' + fixtureNo(i) }));

const TRUCKS = [
  { ar: 'تريلا 18 متر', en: '18 m trailer' },
  { ar: 'تريلا 12 متر', en: '12 m trailer' },
  { ar: 'قلاب 20 متر', en: '20 m tipper' },
  { ar: 'شاسيه حاوية', en: 'Container chassis' }
];

export function buildSeed(now = new Date()) {
  const bookings: Booking[] = [];
  const checkins: Checkin[] = [];
  let permitSeq = 0;

  const ALL = SPEC.concat(EXTRA);
  ALL.forEach(([offset, status, weightDelta = 0, delayMin = 0, opts = {}], i) => {
    const expectedArrival = new Date(now.getTime() + offset * 60000);
    const expectedWeightKg = pick(WEIGHTS, i);
    const booking: Booking = {
      id: 'bk-' + String(i + 1).padStart(3, '0'),
      ref: 'BK-' + (1042 + i * 7),
      plate: pick(PLATES, i),
      driver: pick(DRIVERS, i),
      phone: '01000000000',
      company: pick(COMPANIES, i),
      container: containerFor(i),
      cargo: pick(CARGO, i),
      expectedWeightKg,
      expectedArrival: expectedArrival.toISOString(),
      appointmentWindow: {
        from: new Date(expectedArrival.getTime() - 15 * 60000).toISOString(),
        to: new Date(expectedArrival.getTime() + 30 * 60000).toISOString()
      },
      driverId: demoDriverId(i + 1),
      cargoReleased: ![15, 18].includes(i),
      hourlyRate: 850,
      gate: 'G' + ((i % 3) + 1),
      status: 'expected',
      createdAt: new Date(now.getTime() - 8 * 3600 * 1000).toISOString(),
      shippingLine: pick(LINES, i),
      sealNo: 'SL-' + String(770000 + i * 137),
      blNo: 'BL-2026-' + String(4100 + i * 53),
      dock: 'B' + ((i % 4) + 1),
      truckType: pick(TRUCKS, i),
      priority: i % 7 === 0 ? 'priority' : 'normal',
      searchKey: ''
    };
    booking.searchKey = [
      booking.ref, booking.plate, booking.container,
      booking.company.ar, booking.company.en, booking.driver.ar, booking.driver.en,
      booking.cargo.ar, booking.cargo.en, booking.shippingLine.ar, booking.shippingLine.en
    ].join(' ').toLowerCase();
    booking.customsFile = buildCustomsFile(booking, i, now);
    bookings.push(booking);

    if (status === 'expected') return;

    const checkinAt = new Date(expectedArrival.getTime() + delayMin * 60000);
    const weightKg = Math.round(expectedWeightKg * (1 + weightDelta));
    const plate = opts.plateDelta ? pick(PLATES, (i + 3)) : pick(PLATES, i);
    const container = opts.containerDelta ? containerFor(i + 5) : containerFor(i);
    const driverId = opts.driverDelta ? demoDriverId(i + 100) : booking.driverId;
    const verdict = status === 'permitted' ? 'ok' : 'mismatch';
    const permit = status === 'permitted' || status === 'approved';
    if (permit) permitSeq += 1;
    const decisionAt = new Date(checkinAt.getTime() + (status === 'approved' ? 52 : 18 + (i % 6) * 14) * 60000);

    const checks: Check[] = [
      { key: 'plate', ok: !opts.plateDelta, expected: pick(PLATES, i), actual: plate },
      { key: 'driverId', ok: !opts.driverDelta, expected: booking.driverId, actual: driverId },
      { key: 'container', ok: !opts.containerDelta, expected: containerFor(i), actual: container },
      {
        key: 'weight', ok: Math.abs(weightDelta) <= 0.05, expected: expectedWeightKg, actual: weightKg,
        diffKg: weightKg - expectedWeightKg, diffPct: Math.abs(weightDelta)
      },
      { key: 'window', ok: delayMin <= 30, expected: booking.appointmentWindow.to, lateMin: delayMin }
    ];

    const checkin: Checkin = {
      id: 'ci-' + String(checkins.length + 1).padStart(3, '0'),
      bookingId: booking.id,
      plate,
      container,
      weightKg,
      at: checkinAt.toISOString(),
      checks,
      verdict,
      reason: opts.reason || null,
      permitNo: permit ? 'PG-' + booking.ref.replace(/\D/g, '') + '-' + String(permitSeq).padStart(4, '0') : null,
      permitAt: permit ? decisionAt.toISOString() : null,
      decision: status === 'permitted' ? 'auto' : status === 'approved' ? 'approved' : status === 'rejected' ? 'rejected' : null,
      decisionNote: opts.note || null,
      decidedAt: permit || status === 'rejected' ? decisionAt.toISOString() : null,
      decidedBy: status === 'approved' || status === 'rejected' ? 'supervisor' : null,
      raisedBy: 'guard',
      raisedAt: checkinAt.toISOString(),
      by: 'guard'
    };
    checkins.push(checkin);
    booking.status = status === 'approved' ? 'permitted' : status;
  });

  // Seed the tamper-evident trail from the decisions already in the data,
  // in the order a shift would have produced them. The timestamps are fixed
  // rather than taken from the clock: every instance must build the same seed
  // chain, or two instances seeding the shared store produce different hashes
  // for the same sequence number and the chain fails its own verification.
  const SEED_AT = '2026-01-01T06:00:00.000Z';
  const audit: AuditInput[] = [];
  for (const c of checkins) {
    const b = bookings.find((x) => x.id === c.bookingId);
    if (!b || !c.reason) continue;
    audit.push({
      actor: c.raisedBy || 'guard',
      action: 'exception_raised',
      subject: b.ref,
      detail: { reason: c.reason, at: SEED_AT },
      at: SEED_AT
    });
    if (c.decision === 'approved') {
      audit.push({
        actor: c.decidedBy || 'supervisor',
        action: 'exception_approved',
        subject: b.ref,
        detail: { note: c.decisionNote, permitNo: c.permitNo, at: SEED_AT },
        at: SEED_AT
      });
    }
    if (c.decision === 'rejected') {
      audit.push({
        actor: c.decidedBy || 'supervisor',
        action: 'exception_rejected',
        subject: b.ref,
        detail: { note: c.decisionNote, at: SEED_AT },
        at: SEED_AT
      });
    }
  }

  for (const b of bookings) {
    if (b.customsFile && b.customsFile.releaseStatus === 'released') {
      audit.push({
        actor: 'broker',
        action: 'customs_released',
        subject: b.ref,
        detail: { declarationNo: b.customsFile.declarationNo, at: SEED_AT },
        at: SEED_AT
      });
    }
  }

  return { bookings, checkins, reasonKeys: REASON_KEYS, audit };
}
