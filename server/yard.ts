// The yard's domain: what a container file holds, how storage money is worked
// out, and where the records live. One file per collection in the shared store,
// seeded on first boot so the demo has something to walk through.
import crypto from 'node:crypto';
import { kvFromEnv, type Kv } from './persistence.ts';
import * as audit from './audit.ts';

export type Bi = { ar: string; en: string };
export type Role = 'manager' | 'supervisor' | 'clerk' | 'accountant';
export type ContainerStatus = 'on_quay' | 'in_yard' | 'pending' | 'delivered';
export type MoveKind = 'discharge' | 'gate_in' | 'yard_move' | 'gate_out';
export type PayBasis = 'day' | 'move' | 'salary';
export type ServiceKind = 'pilotage' | 'towage' | 'mooring' | 'lashing' | 'other';
export type VesselStatus = 'expected' | 'alongside' | 'working' | 'completed';

export const CONTAINER_STATUSES: readonly ContainerStatus[] = ['on_quay', 'in_yard', 'pending', 'delivered'];
export const MOVE_KINDS: readonly MoveKind[] = ['discharge', 'gate_in', 'yard_move', 'gate_out'];
export const SERVICE_KINDS: readonly ServiceKind[] = ['pilotage', 'towage', 'mooring', 'lashing', 'other'];
export const PAY_BASIS: readonly PayBasis[] = ['day', 'move', 'salary'];
export const VESSEL_STATUSES: readonly VesselStatus[] = ['expected', 'alongside', 'working', 'completed'];

/* ---------------- positions: the people on a yard and what each may do ---------------- */
export type PositionGroup = 'vessel' | 'yard' | 'office';

export type Position = {
  key: string;
  ar: string;
  en: string;
  group: PositionGroup;
  // What this position is allowed to record. The role on the account is the
  // hard gate; this list is what the directory shows and what a move is
  // attributed to.
  caps: readonly string[];
};

export const POSITIONS: readonly Position[] = [
  { key: 'shipping_agent', ar: 'الوكيل الملاحي', en: 'Shipping Agent', group: 'vessel', caps: ['vessel.register', 'vessel.services'] },
  { key: 'harbour_pilot', ar: 'المرشد', en: 'Harbour Pilot', group: 'vessel', caps: ['vessel.services'] },
  { key: 'tug_master', ar: 'قبطان القاطرة', en: 'Tug Master', group: 'vessel', caps: ['vessel.services'] },
  { key: 'mooring_gang', ar: 'عمال الرباط', en: 'Mooring Gang', group: 'vessel', caps: ['vessel.services'] },
  { key: 'berth_planner', ar: 'مخطط الأرصفة', en: 'Berth Planner', group: 'vessel', caps: ['vessel.register', 'vessel.services'] },
  { key: 'quay_crane', ar: 'مشغل ونش الرصيف', en: 'Quay Crane Operator', group: 'vessel', caps: ['container.discharge'] },
  { key: 'stevedore', ar: 'مشرف التفريغ', en: 'Stevedore Supervisor', group: 'vessel', caps: ['container.discharge', 'container.move'] },
  { key: 'lashing', ar: 'عمال التربيط', en: 'Lashing Gang', group: 'vessel', caps: ['vessel.services'] },
  { key: 'yard_planner', ar: 'مخطط الساحة', en: 'Yard Planner', group: 'yard', caps: ['container.move', 'container.place'] },
  { key: 'tally_clerk', ar: 'التالي', en: 'Tally Clerk', group: 'yard', caps: ['container.receive', 'container.move'] },
  { key: 'reach_stacker', ar: 'مشغل الرافعة', en: 'Reach Stacker Operator', group: 'yard', caps: ['container.move'] },
  { key: 'terminal_tractor', ar: 'سائق الشاسيه', en: 'Terminal Tractor Driver', group: 'yard', caps: ['container.move'] },
  { key: 'gate_clerk', ar: 'موظف البوابة', en: 'Gate Clerk', group: 'yard', caps: ['container.gate_out', 'container.gate_in'] },
  { key: 'weighbridge', ar: 'الوزّان', en: 'Weighbridge Operator', group: 'yard', caps: ['container.weigh'] },
  { key: 'reefer_tech', ar: 'فني المبردة', en: 'Reefer Technician', group: 'yard', caps: ['container.inspect'] },
  { key: 'mr_tech', ar: 'فني الصيانة والإصلاح', en: 'M&R Technician', group: 'yard', caps: ['container.inspect', 'container.damage'] },
  { key: 'security', ar: 'الأمن', en: 'Security Officer', group: 'yard', caps: ['container.gate_in', 'container.gate_out'] },
  { key: 'shift_supervisor', ar: 'مشرف الوردية', en: 'Shift Supervisor', group: 'office', caps: ['container.release', 'invoice.issue', 'reports.view'] },
  { key: 'operations_manager', ar: 'مدير التشغيل', en: 'Operations Manager', group: 'office', caps: ['tariff.edit', 'staff.edit', 'reports.view', 'invoice.issue'] },
  { key: 'customs_broker', ar: 'المخلص الجمركي', en: 'Customs Broker', group: 'office', caps: ['container.release'] }
];

export const positionOf = (key: string): Position | null => POSITIONS.find((p) => p.key === key) ?? null;

/* ---------------- tariff ---------------- */
export type Tariff = {
  yardId: string;
  yardName: Bi;
  currency: 'USD' | 'EGP';
  freeDays: number;
  rate20: number;
  rate40: number;
  dgMultiplier: number;
  oogMultiplier: number;
  source: Bi;
  updatedAt: string;
  updatedBy: string;
};

/* ---------------- records ---------------- */
export type Photo = { id: string; filename: string; mimeType: string; size: number; at: string; by: string };

export type YardPosition = { block: string; row: number; tier: number };

export type Container = {
  id: string;
  number: string;
  isoType: string;
  size: 20 | 40;
  line: Bi;
  blNo: string;
  acid: string | null;
  customer: Bi;
  vesselId: string | null;
  status: ContainerStatus;
  position: YardPosition | null;
  dg: boolean;
  oog: boolean;
  grossKg: number;
  sealNo: string;
  condition: 'good' | 'damaged';
  damageNote: string | null;
  dischargedAt: string;
  gateOutAt: string | null;
  releasedTo: string | null;
  invoiceNo: string | null;
  photos: Photo[];
  updatedAt: string;
};

export type Move = {
  id: string;
  containerId: string;
  kind: MoveKind;
  at: string;
  staffId: string;
  staffName: Bi;
  position: string;
  docNo: string | null;
  note: string | null;
  signatureName: string | null;
};

export type Staff = {
  id: string;
  name: Bi;
  position: string;
  shift: 'morning' | 'evening' | 'night';
  payBasis: PayBasis;
  rate: number;
  phone: string;
  active: boolean;
};

export type Vessel = {
  id: string;
  name: string;
  voyage: string;
  callNo: string;
  agent: Bi;
  berth: string;
  eta: string;
  ata: string | null;
  atd: string | null;
  status: VesselStatus;
  updatedAt: string;
};

export type VesselService = {
  id: string;
  vesselId: string;
  kind: ServiceKind;
  provider: Bi;
  staffId: string | null;
  qty: number;
  unitPrice: number;
  currency: 'USD' | 'EGP';
  at: string;
  note: string | null;
};

/* ---------------- money: the storage clock ---------------- */
export const DAY_MS = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Midnight of the Cairo calendar day an instant falls in, as UTC ms. */
export function cairoDayStart(iso: string | number): number {
  const d = typeof iso === 'number' ? new Date(iso) : new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Africa/Cairo'
  }).formatToParts(d);
  const get = (t: string) => Number((parts.find((p) => p.type === t) ?? { value: '0' }).value);
  return Date.UTC(get('year'), get('month') - 1, get('day'));
}

export type ChargeLine = { day: number; date: string; free: boolean; rate: number; amount: number };

export type Charge = {
  days: number;
  freeDays: number;
  billableDays: number;
  baseRate: number;
  multiplier: number;
  rate: number;
  amount: number;
  currency: 'USD' | 'EGP';
  from: string;
  to: string;
  running: boolean;
  lines: ChargeLine[];
};

/**
 * The storage clock: from the day the box hit the quay to the day it left the
 * gate, the first `freeDays` are free and every day after is charged at the
 * box's rate. Dangerous goods and out-of-gauge boxes carry a multiplier.
 * A box still in the yard keeps ticking, so the figure is what it owes today.
 */
export function storageCharge(c: Container, t: Tariff, now = Date.now()): Charge {
  const start = cairoDayStart(c.dischargedAt);
  const end = cairoDayStart(c.gateOutAt ?? now);
  const days = Math.max(0, Math.round((end - start) / DAY_MS));
  const base = c.size === 40 ? t.rate40 : t.rate20;
  const multiplier = round2((c.dg ? t.dgMultiplier : 1) * (c.oog ? t.oogMultiplier : 1));
  const rate = round2(base * multiplier);
  const billableDays = Math.max(0, days - t.freeDays);
  const lines: ChargeLine[] = [];
  // Day 0 is the discharge day itself; the box has been there `days` days, so
  // the charged lines are the ones from the first day past the free window.
  for (let day = 0; day < days; day += 1) {
    const free = day < t.freeDays;
    // The line carries the day the charge is for: the first day after
    // discharge, so a box still in the yard has today on its invoice.
    const date = new Date(start + (day + 1) * DAY_MS).toISOString().slice(0, 10);
    lines.push({ day, date, free, rate: free ? 0 : rate, amount: free ? 0 : rate });
  }
  return {
    days,
    freeDays: t.freeDays,
    billableDays,
    baseRate: base,
    multiplier,
    rate,
    amount: round2(rate * billableDays),
    currency: t.currency,
    from: new Date(start).toISOString(),
    to: new Date(end).toISOString(),
    running: c.gateOutAt === null,
    lines
  };
}

export type InvoiceLine = { label: Bi; date: string; qty: number; rate: number; amount: number };

export type Invoice = {
  no: string;
  kind: 'container' | 'vessel';
  subject: Bi;
  reference: string;
  issuedAt: string;
  currency: 'USD' | 'EGP';
  lines: InvoiceLine[];
  subtotal: number;
  total: number;
  charge: Charge | null;
};

export function containerInvoice(c: Container, t: Tariff, now = Date.now()): Invoice {
  const charge = storageCharge(c, t, now);
  const lines: InvoiceLine[] = [];
  for (const line of charge.lines) {
    if (line.free) continue;
    lines.push({
      label: { ar: 'تخزين يوم ' + (line.day + 1) + ' — ' + c.size + ' قدم', en: 'Storage day ' + (line.day + 1) + ' — ' + c.size + 'ft' },
      date: line.date,
      qty: 1,
      rate: line.rate,
      amount: line.amount
    });
  }
  return {
    no: c.invoiceNo ?? 'INV-' + c.number.slice(-7),
    kind: 'container',
    subject: c.customer,
    reference: c.number,
    issuedAt: new Date(now).toISOString(),
    currency: charge.currency,
    lines,
    subtotal: charge.amount,
    total: charge.amount,
    charge
  };
}

export function vesselInvoice(v: Vessel, services: VesselService[]): Invoice {
  const own = services.filter((s) => s.vesselId === v.id);
  const lines: InvoiceLine[] = own.map((s) => {
    const label = SERVICE_LABELS[s.kind];
    return { label, date: s.at.slice(0, 10), qty: s.qty, rate: s.unitPrice, amount: round2(s.qty * s.unitPrice) };
  });
  const subtotal = round2(lines.reduce((sum, l) => sum + l.amount, 0));
  return {
    no: 'VSL-' + v.callNo,
    kind: 'vessel',
    subject: v.agent,
    reference: v.name + ' / ' + v.voyage,
    issuedAt: new Date().toISOString(),
    currency: own.find((s) => s.currency)?.currency ?? 'USD',
    lines,
    subtotal,
    total: subtotal,
    charge: null
  };
}

export const SERVICE_LABELS: Record<ServiceKind, Bi> = {
  pilotage: { ar: 'إرشاد', en: 'Pilotage' },
  towage: { ar: 'قطر', en: 'Towage' },
  mooring: { ar: 'رباط', en: 'Mooring' },
  lashing: { ar: 'تربيط', en: 'Lashing' },
  other: { ar: 'خدمة أخرى', en: 'Other service' }
};

/* ---------------- seed ---------------- */
// Deterministic pseudo-random so every boot and every reset gives the same yard.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LINES: Bi[] = [
  { ar: 'ميرسك', en: 'Maersk' },
  { ar: 'إم إس سي', en: 'MSC' },
  { ar: 'سي إم إيه - سي جي إم', en: 'CMA CGM' },
  { ar: 'كوسكو', en: 'COSCO' },
  { ar: 'إيفرجرين', en: 'Evergreen' },
  { ar: 'هباج لويد', en: 'Hapag-Lloyd' },
  { ar: 'ون', en: 'ONE' }
];

const CUSTOMERS: Bi[] = [
  { ar: 'شركة النيل للتجارة', en: 'Nile Trading Co.' },
  { ar: 'الأهرام للأغذية', en: 'Al Ahram Foods' },
  { ar: 'دلتا للمواد الكيماوية', en: 'Delta Chemicals' },
  { ar: 'مصنع الإسكندرية للصلب', en: 'Alexandria Steel Works' },
  { ar: 'الشرق للتوزيع', en: 'El Shark Distribution' },
  { ar: 'المصرية للأجهزة', en: 'Egyptian Appliances' },
  { ar: 'بورسعيد للورق', en: 'Port Said Paper' }
];

const AGENTS: Bi[] = [
  { ar: 'وكالة الإسكندرية الملاحية', en: 'Alexandria Shipping Agency' },
  { ar: 'الشرق الأوسط للوكالات', en: 'Middle East Agencies' },
  { ar: 'دلتا شيبنج', en: 'Delta Shipping' }
];

const STAFF_SEED: Array<{ name: Bi; position: string; shift: Staff['shift']; payBasis: PayBasis; rate: number }> = [
  { name: { ar: 'محمود عبد العال', en: 'Mahmoud Abdel Aal' }, position: 'operations_manager', shift: 'morning', payBasis: 'salary', rate: 22000 },
  { name: { ar: 'هشام فتحي', en: 'Hesham Fathy' }, position: 'shift_supervisor', shift: 'morning', payBasis: 'salary', rate: 14000 },
  { name: { ar: 'كريم السيد', en: 'Karim El Sayed' }, position: 'shift_supervisor', shift: 'evening', payBasis: 'salary', rate: 14000 },
  { name: { ar: 'أحمد سمير', en: 'Ahmed Samir' }, position: 'tally_clerk', shift: 'morning', payBasis: 'move', rate: 12 },
  { name: { ar: 'مصطفى جابر', en: 'Mostafa Gaber' }, position: 'tally_clerk', shift: 'evening', payBasis: 'move', rate: 12 },
  { name: { ar: 'عمرو حسن', en: 'Amr Hassan' }, position: 'gate_clerk', shift: 'morning', payBasis: 'day', rate: 550 },
  { name: { ar: 'سعيد إبراهيم', en: 'Saeed Ibrahim' }, position: 'gate_clerk', shift: 'night', payBasis: 'day', rate: 550 },
  { name: { ar: 'طارق منصور', en: 'Tarek Mansour' }, position: 'yard_planner', shift: 'morning', payBasis: 'salary', rate: 16000 },
  { name: { ar: 'وليد رشاد', en: 'Walid Rashad' }, position: 'reach_stacker', shift: 'morning', payBasis: 'move', rate: 18 },
  { name: { ar: 'حسن عادل', en: 'Hassan Adel' }, position: 'reach_stacker', shift: 'evening', payBasis: 'move', rate: 18 },
  { name: { ar: 'إسلام نبيل', en: 'Islam Nabil' }, position: 'terminal_tractor', shift: 'morning', payBasis: 'move', rate: 10 },
  { name: { ar: 'رامي صلاح', en: 'Ramy Salah' }, position: 'terminal_tractor', shift: 'evening', payBasis: 'move', rate: 10 },
  { name: { ar: 'شريف لطفي', en: 'Sherif Lotfy' }, position: 'quay_crane', shift: 'morning', payBasis: 'move', rate: 25 },
  { name: { ar: 'ياسر كمال', en: 'Yasser Kamal' }, position: 'stevedore', shift: 'morning', payBasis: 'day', rate: 700 },
  { name: { ar: 'عبد الله ماهر', en: 'Abdullah Maher' }, position: 'weighbridge', shift: 'morning', payBasis: 'day', rate: 520 },
  { name: { ar: 'نادر عز', en: 'Nader Ezz' }, position: 'mr_tech', shift: 'morning', payBasis: 'day', rate: 800 },
  { name: { ar: 'أيمن قدري', en: 'Ayman Qadry' }, position: 'reefer_tech', shift: 'morning', payBasis: 'day', rate: 850 },
  { name: { ar: 'مينا عادل', en: 'Mina Adel' }, position: 'security', shift: 'night', payBasis: 'day', rate: 480 },
  { name: { ar: 'جمال الدين', en: 'Gamal Eldin' }, position: 'harbour_pilot', shift: 'morning', payBasis: 'move', rate: 900 },
  { name: { ar: 'ربيع مسعود', en: 'Rabie Masoud' }, position: 'tug_master', shift: 'morning', payBasis: 'move', rate: 1200 },
  { name: { ar: 'فريق الرباط', en: 'Mooring gang A' }, position: 'mooring_gang', shift: 'morning', payBasis: 'move', rate: 400 },
  { name: { ar: 'فريق التربيط', en: 'Lashing gang A' }, position: 'lashing', shift: 'morning', payBasis: 'move', rate: 450 },
  { name: { ar: 'حسام الدين', en: 'Hossam Eldin' }, position: 'berth_planner', shift: 'morning', payBasis: 'salary', rate: 18000 },
  { name: { ar: 'وائل سمير', en: 'Wael Samir' }, position: 'shipping_agent', shift: 'morning', payBasis: 'salary', rate: 20000 },
  { name: { ar: 'ماجد فؤاد', en: 'Maged Fouad' }, position: 'customs_broker', shift: 'morning', payBasis: 'move', rate: 600 }
];

const VESSEL_SEED: Array<{ name: string; voyage: string; berth: string; daysAgo: number; status: VesselStatus }> = [
  { name: 'MSC ALEXANDRIA', voyage: 'XA624R', berth: 'B2', daysAgo: 2, status: 'working' },
  { name: 'MAERSK SEALAND', voyage: 'MS118W', berth: 'B1', daysAgo: 1, status: 'working' },
  { name: 'CMA CGM TANIT', voyage: 'CT340E', berth: 'B3', daysAgo: 6, status: 'completed' },
  { name: 'COSCO SHIPPING ROSE', voyage: 'CS77N', berth: 'B2', daysAgo: 9, status: 'completed' },
  { name: 'EVER LOTUS', voyage: 'EL902S', berth: 'B1', daysAgo: 14, status: 'completed' },
  { name: 'HAPAG BERLIN', voyage: 'HB455A', berth: '', daysAgo: -1, status: 'expected' }
];

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

function containerNumber(rand: () => number, i: number): string {
  const owners = ['MSKU', 'MSCU', 'CMAU', 'COSU', 'EGHU', 'HLXU', 'ONEU'];
  const owner = owners[Math.floor(rand() * owners.length)] ?? 'MSKU';
  return owner + pad(1000000 + i * 7919, 7);
}

export type YardData = {
  containers: Container[];
  vessels: Vessel[];
  staff: Staff[];
  moves: Move[];
  services: VesselService[];
  tariff: Tariff;
};

export function buildSeed(now = Date.now()): YardData {
  const rand = rng(20261217);
  const staff: Staff[] = STAFF_SEED.map((s, i) => ({
    id: 'ST-' + pad(i + 1, 3),
    name: s.name,
    position: s.position,
    shift: s.shift,
    payBasis: s.payBasis,
    rate: s.rate,
    phone: '0100' + pad(100000 + i * 173, 6),
    active: true
  }));

  const vessels: Vessel[] = VESSEL_SEED.map((v, i) => {
    const eta = now + v.daysAgo * DAY_MS;
    const alongside = v.status !== 'expected';
    return {
      id: 'VS-' + pad(i + 1, 3),
      name: v.name,
      voyage: v.voyage,
      callNo: 'CALL-' + pad(2026 + i, 4) + '-' + pad(i + 11, 2),
      agent: AGENTS[i % AGENTS.length] ?? AGENTS[0] ?? { ar: '', en: '' },
      berth: v.berth,
      eta: new Date(eta).toISOString(),
      ata: alongside ? new Date(eta + 3 * 3600_000).toISOString() : null,
      atd: v.status === 'completed' ? new Date(eta + 26 * 3600_000).toISOString() : null,
      status: v.status,
      updatedAt: new Date(now).toISOString()
    };
  });

  const blocks = ['A', 'B', 'C', 'D'];
  const containers: Container[] = [];
  const moves: Move[] = [];
  const tally = staff.filter((s) => s.position === 'tally_clerk');
  const crane = staff.find((s) => s.position === 'quay_crane');
  const gate = staff.find((s) => s.position === 'gate_clerk');
  const stacker = staff.filter((s) => s.position === 'reach_stacker');

  for (let i = 0; i < 96; i += 1) {
    const ageDays = Math.floor(rand() * 26);
    const dischargedAt = now - ageDays * DAY_MS - Math.floor(rand() * 8) * 3600_000;
    const size: 20 | 40 = rand() > 0.45 ? 40 : 20;
    const dg = rand() > 0.9;
    const oog = rand() > 0.94;
    const vessel = vessels[Math.min(vessels.length - 2, Math.floor(rand() * 5))] ?? vessels[0];
    const delivered = ageDays > 6 && rand() > 0.55;
    const onQuay = !delivered && ageDays < 2 && rand() > 0.6;
    const pending = !delivered && !onQuay && rand() > 0.85;
    const status: ContainerStatus = delivered ? 'delivered' : onQuay ? 'on_quay' : pending ? 'pending' : 'in_yard';
    const position: YardPosition | null = status === 'in_yard' || status === 'pending'
      ? { block: blocks[Math.floor(rand() * blocks.length)] ?? 'A', row: 1 + Math.floor(rand() * 24), tier: 1 + Math.floor(rand() * 4) }
      : null;
    const damaged = rand() > 0.88;
    const c: Container = {
      id: 'CT-' + pad(i + 1, 4),
      number: containerNumber(rand, i),
      isoType: size === 40 ? (rand() > 0.7 ? '45G1' : '42G1') : (rand() > 0.8 ? '22R1' : '22G1'),
      size,
      line: LINES[Math.floor(rand() * LINES.length)] ?? LINES[0] ?? { ar: '', en: '' },
      blNo: 'BL' + pad(700000 + i * 37, 7),
      acid: rand() > 0.4 ? 'EG' + pad(400000 + i * 13, 9) : null,
      customer: CUSTOMERS[Math.floor(rand() * CUSTOMERS.length)] ?? CUSTOMERS[0] ?? { ar: '', en: '' },
      vesselId: vessel ? vessel.id : null,
      status,
      position,
      dg,
      oog,
      grossKg: Math.round((size === 40 ? 18000 : 12000) + rand() * 12000),
      sealNo: 'SL' + pad(100000 + i * 91, 6),
      condition: damaged ? 'damaged' : 'good',
      damageNote: damaged ? (rand() > 0.5 ? 'dent on right panel' : 'bent door locking bar') : null,
      dischargedAt: new Date(dischargedAt).toISOString(),
      gateOutAt: delivered ? new Date(dischargedAt + (3 + Math.floor(rand() * 14)) * DAY_MS).toISOString() : null,
      releasedTo: delivered ? 'ناقل: ' + (CUSTOMERS[i % CUSTOMERS.length]?.ar ?? '') : null,
      invoiceNo: delivered ? 'INV-' + pad(4200 + i, 5) : null,
      photos: [],
      updatedAt: new Date(now).toISOString()
    };
    containers.push(c);

    const tallyClerk = tally[i % Math.max(1, tally.length)];
    moves.push({
      id: 'MV-' + pad(moves.length + 1, 5),
      containerId: c.id,
      kind: 'discharge',
      at: c.dischargedAt,
      staffId: crane?.id ?? 'ST-001',
      staffName: crane?.name ?? { ar: 'مشغل الونش', en: 'Crane operator' },
      position: 'quay_crane',
      docNo: 'EIR-' + pad(1000 + moves.length, 5),
      note: null,
      signatureName: null
    });
    if (c.status === 'in_yard' || c.status === 'pending') {
      moves.push({
        id: 'MV-' + pad(moves.length + 1, 5),
        containerId: c.id,
        kind: 'yard_move',
        at: new Date(new Date(c.dischargedAt).getTime() + 2 * 3600_000).toISOString(),
        staffId: tallyClerk?.id ?? 'ST-004',
        staffName: tallyClerk?.name ?? { ar: 'التالي', en: 'Tally clerk' },
        position: 'tally_clerk',
        docNo: 'EIR-' + pad(1000 + moves.length, 5),
        note: c.position ? 'إلى ' + c.position.block + '-' + c.position.row + '-' + c.position.tier : null,
        signatureName: null
      });
    }
    if (c.status === 'delivered' && c.gateOutAt) {
      moves.push({
        id: 'MV-' + pad(moves.length + 1, 5),
        containerId: c.id,
        kind: 'gate_out',
        at: c.gateOutAt,
        staffId: gate?.id ?? 'ST-006',
        staffName: gate?.name ?? { ar: 'موظف البوابة', en: 'Gate clerk' },
        position: 'gate_clerk',
        docNo: 'EIR-' + pad(1000 + moves.length, 5),
        note: 'خروج نهائي',
        signatureName: 'توقيع المستلم'
      });
    }
    void stacker;
  }

  // A few moves made today, so the productivity board has something to show.
  const todayMoves = containers.filter((c) => c.status === 'in_yard').slice(0, 12);
  for (let i = 0; i < todayMoves.length; i += 1) {
    const c = todayMoves[i];
    if (!c) continue;
    const who = staff[(i * 3 + 8) % staff.length];
    if (!who) continue;
    moves.push({
      id: 'MV-' + pad(moves.length + 1, 5),
      containerId: c.id,
      kind: 'yard_move',
      at: new Date(now - (i + 1) * 37 * 60_000).toISOString(),
      staffId: who.id,
      staffName: who.name,
      position: who.position,
      docNo: 'EIR-' + pad(2000 + i, 5),
      note: 'إعادة رص',
      signatureName: null
    });
  }

  const services: VesselService[] = [];
  for (const v of vessels) {
    if (v.status === 'expected') continue;
    const at = v.ata ?? v.eta;
    const push = (kind: ServiceKind, provider: string, staffKey: string, qty: number, unitPrice: number) => {
      const person = staff.find((s) => s.position === staffKey);
      services.push({
        id: 'SV-' + pad(services.length + 1, 4),
        vesselId: v.id,
        kind,
        provider: person ? person.name : { ar: provider, en: provider },
        staffId: person ? person.id : null,
        qty,
        unitPrice,
        currency: 'USD',
        at,
        note: null
      });
    };
    push('pilotage', 'الإرشاد', 'harbour_pilot', 1, 1850);
    push('towage', 'القاطرات', 'tug_master', 2, 900);
    push('mooring', 'الرباط', 'mooring_gang', 1, 420);
    push('lashing', 'التربيط', 'lashing', 1, 560);
  }

  const tariff: Tariff = {
    yardId: 'ALX-DEKHEILA',
    yardName: { ar: 'ساحة الدخيلة', en: 'El Dekheila yard' },
    currency: 'USD',
    freeDays: 5,
    rate20: 10,
    rate40: 20,
    dgMultiplier: 2,
    oogMultiplier: 1.5,
    source: { ar: 'تعريفة الإسكندرية والدخيلة المنشورة', en: 'Published Alexandria and El Dekheila tariff' },
    updatedAt: new Date(now).toISOString(),
    updatedBy: 'system'
  };

  return { containers, vessels, staff, moves, services, tariff };
}

/* ---------------- store ---------------- */
// One key per collection, one version stamp. A write saves only the collection
// it changed and bumps the stamp; any instance holding an older stamp reloads
// before it answers, so two serverless instances cannot drift apart for long.
type Collections = YardData;

const kv: Kv | null = kvFromEnv();
const K = {
  containers: 'yard:containers',
  vessels: 'yard:vessels',
  staff: 'yard:staff',
  moves: 'yard:moves',
  services: 'yard:services',
  tariff: 'yard:tariff',
  version: 'yard:version',
  seq: 'yard:seq',
  audit: 'yard:audit'
};

let data: Collections = buildSeed();
let seenVersion: string | null = null;
let seq = 1000;

const pending = new Set<Promise<unknown>>();
function track(work: Promise<unknown>): void {
  pending.add(work);
  void work.finally(() => pending.delete(work));
}

export async function flushed(): Promise<void> {
  while (pending.size) await Promise.all([...pending].map((p) => p.catch(() => undefined)));
}

function save(key: string, value: unknown): void {
  if (!kv) return;
  track(kv.set(key, JSON.stringify(value))
    .then(() => kv.incr(K.version))
    .catch((e: unknown) => console.error('yard: save ' + key + ' failed', e instanceof Error ? e.message : e)));
}

/** Reload from the shared store when another instance has written since we read. */
export async function hydrate(force = false): Promise<void> {
  if (!kv) return;
  const stamp = await kv.get(K.version).catch(() => null);
  if (!force && stamp && stamp === seenVersion) return;
  const [containers, vessels, staff, moves, services, tariff, savedSeq] = await Promise.all([
    kv.get(K.containers), kv.get(K.vessels), kv.get(K.staff), kv.get(K.moves),
    kv.get(K.services), kv.get(K.tariff), kv.get(K.seq)
  ]);
  const parse = <T>(raw: string | null, fallback: T): T => {
    if (!raw) return fallback;
    try { return JSON.parse(raw) as T; } catch { return fallback; }
  };
  data = {
    containers: parse(containers, data.containers),
    vessels: parse(vessels, data.vessels),
    staff: parse(staff, data.staff),
    moves: parse(moves, data.moves),
    services: parse(services, data.services),
    tariff: parse(tariff, data.tariff)
  };
  if (savedSeq) seq = Number(savedSeq) || seq;
  seenVersion = stamp;
}

export function snapshot(): Collections {
  return data;
}

export function reset(now = Date.now()): void {
  data = buildSeed(now);
  seenVersion = null;
  if (!kv) return;
  save(K.containers, data.containers);
  save(K.vessels, data.vessels);
  save(K.staff, data.staff);
  save(K.moves, data.moves);
  save(K.services, data.services);
  save(K.tariff, data.tariff);
}

export function nextId(prefix: string): string {
  seq += 1;
  if (kv) track(kv.incr(K.seq).catch(() => undefined));
  return prefix + '-' + pad(seq, 5);
}

export function findContainer(id: string): Container | null {
  return data.containers.find((c) => c.id === id || c.number === id) ?? null;
}

export function findVessel(id: string): Vessel | null {
  return data.vessels.find((v) => v.id === id || v.callNo === id) ?? null;
}

export function findStaff(id: string): Staff | null {
  return data.staff.find((s) => s.id === id) ?? null;
}

export function saveContainer(next: Container): void {
  next.updatedAt = new Date().toISOString();
  const at = data.containers.findIndex((c) => c.id === next.id);
  if (at >= 0) data.containers[at] = next;
  else data.containers.unshift(next);
  save(K.containers, data.containers);
}

export function saveVessel(next: Vessel): void {
  next.updatedAt = new Date().toISOString();
  const at = data.vessels.findIndex((v) => v.id === next.id);
  if (at >= 0) data.vessels[at] = next;
  else data.vessels.unshift(next);
  save(K.vessels, data.vessels);
}

export function saveStaff(next: Staff): void {
  const at = data.staff.findIndex((s) => s.id === next.id);
  if (at >= 0) data.staff[at] = next;
  else data.staff.push(next);
  save(K.staff, data.staff);
}

export function addMove(move: Move): void {
  data.moves.push(move);
  save(K.moves, data.moves);
}

export function addService(service: VesselService): void {
  data.services.push(service);
  save(K.services, data.services);
}

export function saveTariff(next: Tariff): void {
  data.tariff = next;
  save(K.tariff, data.tariff);
}

export function movesOf(containerId: string): Move[] {
  return data.moves.filter((m) => m.containerId === containerId).sort((a, b) => a.at.localeCompare(b.at));
}

export function movesToday(now = Date.now()): Move[] {
  const start = cairoDayStart(now);
  return data.moves.filter((m) => new Date(m.at).getTime() >= start);
}

/** Alerts derived from the clock, never stored: a box whose free days are
 *  nearly up, and a box that is already costing its customer money. */
export type Alert = {
  id: string;
  kind: 'free_days_ending' | 'overdue' | 'damaged' | 'dg';
  containerId: string;
  number: string;
  daysLeft: number;
  amount: number;
  currency: 'USD' | 'EGP';
};

export function alerts(now = Date.now()): Alert[] {
  const t = data.tariff;
  const out: Alert[] = [];
  for (const c of data.containers) {
    if (c.status === 'delivered' || c.status === 'on_quay') continue;
    const charge = storageCharge(c, t, now);
    const daysLeft = charge.freeDays - charge.days;
    if (daysLeft <= 2 && daysLeft >= 0) {
      out.push({ id: 'free_days_ending:' + c.id, kind: 'free_days_ending', containerId: c.id, number: c.number, daysLeft, amount: charge.amount, currency: charge.currency });
    } else if (daysLeft < 0) {
      out.push({ id: 'overdue:' + c.id, kind: 'overdue', containerId: c.id, number: c.number, daysLeft, amount: charge.amount, currency: charge.currency });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function auditSink(): void {
  audit.onAppend((entry) => {
    if (!kv) return;
    track(kv.set(K.audit + ':' + entry.seq, JSON.stringify(entry)).catch(() => undefined));
  });
}

export async function hydrateAudit(): Promise<void> {
  if (!kv) return;
  const keys = await kv.keys(K.audit + ':*').catch(() => [] as string[]);
  const entries = await Promise.all(keys.map((k) => kv.get(k).catch(() => null)));
  const parsed: audit.AuditEntry[] = [];
  for (const raw of entries) {
    if (!raw) continue;
    try { parsed.push(JSON.parse(raw) as audit.AuditEntry); } catch { /* skip a torn record */ }
  }
  if (parsed.length) audit.restore(parsed);
}

/* ---------------- photos: bytes live beside the records ---------------- */
// A phone photo is downscaled in the browser before it is sent, so one box's
// pictures fit in a single small value and survive a cold start.
const photoCache = new Map<string, { mimeType: string; base64: string }>();

export function savePhoto(id: string, mimeType: string, base64: string): void {
  photoCache.set(id, { mimeType, base64 });
  if (!kv) return;
  track(kv.set('yard:photo:' + id, JSON.stringify({ mimeType, base64 }))
    .catch((e: unknown) => console.error('yard: photo save failed', e instanceof Error ? e.message : e)));
}

export async function loadPhoto(id: string): Promise<{ mimeType: string; base64: string } | null> {
  const cached = photoCache.get(id);
  if (cached) return cached;
  if (!kv) return null;
  const raw = await kv.get('yard:photo:' + id).catch(() => null);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { mimeType: string; base64: string };
    photoCache.set(id, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function seedSignature(): string {
  return crypto.createHash('sha256').update(data.containers.length + ':' + data.moves.length).digest('hex').slice(0, 12);
}
