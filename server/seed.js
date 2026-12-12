// بيانات تجريبية واقعية — مولدة عند تشغيل السيرفر بتاريخ اليوم
import { buildCustomsFile } from './customs.js';
const LETTERS = { A:10,B:12,C:13,D:14,E:15,F:16,G:17,H:18,I:19,J:20,K:21,L:23,M:24,N:25,O:26,P:27,Q:28,R:29,S:30,T:31,U:32,V:34,W:35,X:36,Y:37,Z:38 };

export function containerCheckDigit(body) {
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = body[i];
    const v = /[0-9]/.test(ch) ? Number(ch) : LETTERS[ch];
    sum += v * Math.pow(2, i);
  }
  return String(sum % 11 % 10);
}
export function containerNumber(prefix, digits6) {
  const body = prefix + digits6;
  return body + containerCheckDigit(body);
}

const COMPANIES = [
  { ar: 'الإسكندرية لتداول الحاويات', en: 'Alexandria Container Handling' },
  { ar: 'الشركة المصرية للشحن البحري', en: 'Egyptian Shipping Co.' },
  { ar: 'أوراسكوم للإنشاءات', en: 'Orascom Construction' },
  { ar: 'دلتا للصناعات الغذائية', en: 'Delta Food Industries' },
  { ar: 'النصر للتصدير والاستيراد', en: 'El Nasr Export & Import' },
  { ar: 'ترانسمار للشحن', en: 'Transmar Shipping' },
  { ar: 'كارجو ترانس إيجيبت', en: 'Cargo Trans Egypt' },
  { ar: 'سيدي كرير للبتروكيماويات', en: 'Sidi Kerir Petrochemicals' },
  { ar: 'بشاي للصلب', en: 'Beshay Steel' },
  { ar: 'السويدي إلكتريك', en: 'Elsewedy Electric' }
];

const DRIVERS = [
  { ar: 'محمود عبد الرحمن', en: 'Mahmoud Abdelrahman' },
  { ar: 'سيد فتحي', en: 'Sayed Fathy' },
  { ar: 'أحمد الشريف', en: 'Ahmed El Sherif' },
  { ar: 'مصطفى كمال', en: 'Mostafa Kamal' },
  { ar: 'رجب السيد', en: 'Ragab El Sayed' },
  { ar: 'عمرو حسن', en: 'Amr Hassan' },
  { ar: 'طارق عبد الله', en: 'Tarek Abdallah' },
  { ar: 'حسنين علي', en: 'Hassanein Ali' },
  { ar: 'صابر محمود', en: 'Saber Mahmoud' },
  { ar: 'إبراهيم فؤاد', en: 'Ibrahim Fouad' },
  { ar: 'وليد سمير', en: 'Walid Samir' },
  { ar: 'خالد منصور', en: 'Khaled Mansour' },
  { ar: 'عاطف رمضان', en: 'Atef Ramadan' },
  { ar: 'يوسف جابر', en: 'Youssef Gaber' },
  { ar: 'شعبان عبد العال', en: 'Shaban Abdelal' },
  { ar: 'سامح رشاد', en: 'Sameh Rashad' },
  { ar: 'فتحي الجندي', en: 'Fathy El Gendy' },
  { ar: 'منير عطية', en: 'Mounir Attia' },
  { ar: 'عادل شعبان', en: 'Adel Shaban' },
  { ar: 'حمدي سليم', en: 'Hamdy Selim' }
];

const PLATES = [
  'س ط ص 4521', 'أ ب ج 1187', 'ن ه و 9034', 'م ك ل 2260', 'د ر س 7751',
  'ع ق ط 3348', 'ص ط م 6612', 'ل م ن 8845', 'ه و أ 1473', 'ج د ر 5590',
  'ط ع ق 2207', 'ك ل م 7719', 'ب ج د 4056', 'ر س ص 9928', 'و ن ه 3374',
  'ق ط ع 1182', 'س ص ط 6645', 'م ن ل 8801', 'أ د ج 2437', 'ن س ر 5563'
];

const CONTAINERS = [
  containerNumber('MSCU', '418372'), containerNumber('MAEU', '907155'),
  containerNumber('CMAU', '236418'), containerNumber('HLXU', '774026'),
  containerNumber('TCLU', '551903'), containerNumber('OOLU', '682417'),
  containerNumber('EGHU', '314590'), containerNumber('SUDU', '825731'),
  containerNumber('TEMU', '460182'), containerNumber('ONEU', '193846'),
  containerNumber('MSCU', '705294'), containerNumber('MAEU', '338015'),
  containerNumber('CMAU', '912467'), containerNumber('HLXU', '247830'),
  containerNumber('TCLU', '869041'), containerNumber('OOLU', '124578'),
  containerNumber('EGHU', '593062'), containerNumber('SUDU', '671249'),
  containerNumber('TEMU', '283954'), containerNumber('ONEU', '508317')
];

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
function containerFor(i) {
  const prefix = CONTAINERS[i % CONTAINERS.length].slice(0, 4);
  const digits = String(100000 + ((i * 7919) % 899999)).slice(-6);
  const body = prefix + digits;
  return body + containerCheckDigit(body);
}

const WEIGHTS = [18400, 22600, 12750, 24800, 15900, 21200, 27600, 13300, 19850, 24100,
                 16700, 25800, 14100, 22350, 17900, 26400, 11600, 20700, 23500, 15250];

const REASON_KEYS = ['overweight', 'plate_mismatch', 'container_mismatch', 'missing_doc'];

function at(base, minutes) {
  return new Date(base.getTime() + minutes * 60000);
}

// spec: [minutesFromNow, status, weightDeltaPct, opts]
const SPEC = [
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
const EXTRA = [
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

const LINES = [
  { ar: 'ميرسك مصر', en: 'Maersk Egypt' },
  { ar: 'سي إم إيه - كيه لاين', en: 'CMA CGM' },
  { ar: 'ميدلوغ', en: 'Medlog' },
  { ar: 'إيفرجرين', en: 'Evergreen' },
  { ar: 'أوشن نتورك إكسبريس', en: 'Ocean Network Express' },
  { ar: 'ترانس مار', en: 'Transmar' }
];

const TRUCKS = [
  { ar: 'تريلا 18 متر', en: '18 m trailer' },
  { ar: 'تريلا 12 متر', en: '12 m trailer' },
  { ar: 'قلاب 20 متر', en: '20 m tipper' },
  { ar: 'شاسيه حاوية', en: 'Container chassis' }
];

export function buildSeed(now = new Date()) {
  const bookings = [];
  const checkins = [];
  let permitSeq = 0;

  const ALL = SPEC.concat(EXTRA);
  ALL.forEach(([offset, status, weightDelta, delayMin = 0, opts = {}], i) => {
    const expectedArrival = new Date(now.getTime() + offset * 60000);
    const expectedWeightKg = WEIGHTS[i % WEIGHTS.length];
    const booking = {
      id: 'bk-' + String(i + 1).padStart(3, '0'),
      ref: 'BK-' + (1042 + i * 7),
      plate: PLATES[i % PLATES.length],
      driver: DRIVERS[i % DRIVERS.length],
      phone: '+20 10 ' + String(2164 + i * 7) + ' ' + String(5332 + i * 13),
      company: COMPANIES[i % COMPANIES.length],
      container: containerFor(i),
      cargo: CARGO[i % CARGO.length],
      expectedWeightKg,
      expectedArrival: expectedArrival.toISOString(),
      appointmentWindow: {
        from: new Date(expectedArrival.getTime() - 15 * 60000).toISOString(),
        to: new Date(expectedArrival.getTime() + 30 * 60000).toISOString()
      },
      driverId: '29' + String(100000000000 + i * 731).slice(0, 12),
      cargoReleased: ![15, 18].includes(i),
      hourlyRate: 850,
      gate: 'G' + ((i % 3) + 1),
      status: 'expected',
      createdAt: new Date(now.getTime() - 8 * 3600 * 1000).toISOString(),
      shippingLine: LINES[i % LINES.length],
      sealNo: 'SL-' + String(770000 + i * 137),
      blNo: 'BL-2026-' + String(4100 + i * 53),
      dock: 'B' + ((i % 4) + 1),
      truckType: TRUCKS[i % TRUCKS.length],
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
    const plate = opts.plateDelta ? PLATES[(i + 3) % PLATES.length] : PLATES[i % PLATES.length];
    const container = opts.containerDelta ? containerFor(i + 5) : containerFor(i);
    const driverId = opts.driverDelta ? '29' + String(100000000000 + (i + 9) * 977).slice(0, 12) : booking.driverId;
    const verdict = status === 'permitted' ? 'ok' : 'mismatch';
    const permit = status === 'permitted' || status === 'approved';
    if (permit) permitSeq += 1;
    const decisionAt = new Date(checkinAt.getTime() + (status === 'approved' ? 52 : 18 + (i % 6) * 14) * 60000);

    const checks = [
      { key: 'plate', ok: !opts.plateDelta, expected: PLATES[i % PLATES.length], actual: plate },
      { key: 'driverId', ok: !opts.driverDelta, expected: booking.driverId, actual: driverId },
      { key: 'container', ok: !opts.containerDelta, expected: containerFor(i), actual: container },
      {
        key: 'weight', ok: Math.abs(weightDelta) <= 0.05, expected: expectedWeightKg, actual: weightKg,
        diffKg: weightKg - expectedWeightKg, diffPct: Math.abs(weightDelta)
      },
      { key: 'window', ok: delayMin <= 30, expected: booking.appointmentWindow.to, lateMin: delayMin }
    ];

    const checkin = {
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
  // in the order a shift would have produced them.
  const audit = [];
  for (const c of checkins) {
    const b = bookings.find((x) => x.id === c.bookingId);
    if (!c.reason) continue;
    audit.push({
      actor: c.raisedBy || 'guard',
      action: 'exception_raised',
      subject: b.ref,
      detail: { reason: c.reason, at: c.raisedAt }
    });
    if (c.decision === 'approved') {
      audit.push({
        actor: c.decidedBy || 'supervisor',
        action: 'exception_approved',
        subject: b.ref,
        detail: { note: c.decisionNote, permitNo: c.permitNo, at: c.decidedAt }
      });
    }
    if (c.decision === 'rejected') {
      audit.push({
        actor: c.decidedBy || 'supervisor',
        action: 'exception_rejected',
        subject: b.ref,
        detail: { note: c.decisionNote, at: c.decidedAt }
      });
    }
  }

  for (const b of bookings) {
    if (b.customsFile && b.customsFile.releaseStatus === 'released') {
      audit.push({
        actor: 'broker',
        action: 'customs_released',
        subject: b.ref,
        detail: { declarationNo: b.customsFile.declarationNo, at: b.customsFile.releasedAt }
      });
    }
  }

  return { bookings, checkins, reasonKeys: REASON_KEYS, audit };
}
