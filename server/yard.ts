// The yard's domain: what a container file holds, how storage money is worked
// out, and where the records live. One file per collection in the shared store,
// seeded on first boot so the demo has something to walk through.
import crypto from 'node:crypto';
import { kvFromEnv, type Kv } from './persistence.ts';
import * as pgstore from './pg.ts';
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

export type Trade = 'import' | 'export' | 'transshipment';

/** What the boxes hold, and what the goods are worth per box. */
export const COMMODITIES: Array<{ key: string; ar: string; en: string; perBox: number }> = [
  { key: 'textiles', ar: 'منسوجات', en: 'Textiles', perBox: 48000 },
  { key: 'food', ar: 'مواد غذائية', en: 'Food', perBox: 26000 },
  { key: 'machinery', ar: 'ماكينات', en: 'Machinery', perBox: 85000 },
  { key: 'electronics', ar: 'إلكترونيات', en: 'Electronics', perBox: 120000 },
  { key: 'chemicals', ar: 'كيماويات', en: 'Chemicals', perBox: 64000 },
  { key: 'general', ar: 'بضائع عامة', en: 'General cargo', perBox: 22000 }
];

/** The country and port a box is bound for, picked by where the ship goes next. */
const DESTINATIONS: Array<{ country: Bi; port: Bi }> = [
  { country: { ar: 'السعودية', en: 'Saudi Arabia' }, port: { ar: 'جدة', en: 'Jeddah' } },
  { country: { ar: 'إيطاليا', en: 'Italy' }, port: { ar: 'جنوة', en: 'Genoa' } },
  { country: { ar: 'تركيا', en: 'Turkey' }, port: { ar: 'إسطنبول', en: 'Istanbul' } },
  { country: { ar: 'اليونان', en: 'Greece' }, port: { ar: 'بيريه', en: 'Piraeus' } },
  { country: { ar: 'الإمارات', en: 'UAE' }, port: { ar: 'جبل علي', en: 'Jebel Ali' } },
  { country: { ar: 'مصر', en: 'Egypt' }, port: { ar: 'الإسكندرية', en: 'Alexandria' } }
];

export type Container = {
  id: string;
  number: string;
  isoType: string;
  size: 20 | 40;
  trade?: Trade;
  commodity?: string;
  cargoValue?: number;
  destCountry?: Bi;
  dischargePort?: Bi;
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
  /* the file a port keeps on a ship */
  imo: string;
  mmsi: string;
  callSign: string;
  flag: Bi;
  flagCode: string;
  originCountry: Bi;
  destCountry: Bi;
  transitCountries: string[];
  type: Bi;
  gt: number;
  dwt: number;
  owner: Bi;
  operator: Bi;
  origin: Bi;
  lastPort: Bi;
  nextPort: Bi;
  draftM: number;
  /* where it is on its way in; simulated, and said so on screen */
  headingDeg: number;
  distanceNm: number;
  speedKn: number;
  simulated: boolean;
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

/* ---------------- warehouses ---------------- */
export type WarehouseItem = {
  id: string;
  description: Bi;
  qty: number;
  unit: Bi;
  volumeM3: number;
  customer: Bi;
  inAt: string;
};

export type WarehouseMove = {
  id: string;
  warehouseId: string;
  kind: 'in' | 'out';
  docNo: string;
  description: Bi;
  qty: number;
  volumeM3: number;
  customer: Bi;
  at: string;
  staffId: string;
  staffName: Bi;
};

export type Warehouse = {
  id: string;
  name: Bi;
  zone: Bi;
  areaM2: number;
  capacityM3: number;
  managerStaffId: string | null;
  items: WarehouseItem[];
};

export type YardData = {
  containers: Container[];
  vessels: Vessel[];
  staff: Staff[];
  moves: Move[];
  services: VesselService[];
  tariff: Tariff;
  warehouses: Warehouse[];
  warehouseMoves: WarehouseMove[];
};

/** What a warehouse holds right now: the goods are the record, the figures follow. */
export function warehouseUsage(w: Warehouse) {
  const used = Math.round(w.items.reduce((sum, item) => sum + item.volumeM3, 0) * 100) / 100;
  return {
    used,
    free: Math.max(0, Math.round((w.capacityM3 - used) * 100) / 100),
    percent: w.capacityM3 > 0 ? Math.round((used / w.capacityM3) * 100) : 0,
    items: w.items.length
  };
}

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
  { name: 'HAPAG BERLIN', voyage: 'HB455A', berth: '', daysAgo: -11, status: 'expected' },
  { name: 'MSC NURIA', voyage: 'MN771E', berth: '', daysAgo: -25, status: 'expected' }
];

// One row per ship in VESSEL_SEED, in the same order: the file a port keeps,
// and where the ship is on its way in. The distance follows the ETA at the
// seeded speed, so the number on the map and the time left agree.
const VESSEL_FACTS: Array<{
  imo: string; mmsi: string; callSign: string; flag: Bi; type: Bi; gt: number; dwt: number;
  owner: Bi; operator: Bi; origin: Bi; lastPort: Bi; nextPort: Bi; draftM: number;
  headingDeg: number; speedKn: number; flagCode: string; originCountry: Bi;
  destCountry: Bi; transitCountries: string[];
}> = [
  { imo: '9776432', mmsi: '636092815', callSign: '5LBN7', flag: { ar: 'ليبريا', en: 'Liberia' }, type: { ar: 'سفينة حاويات', en: 'Container ship' }, gt: 149210, dwt: 158000,
    owner: { ar: 'إم إس سي', en: 'MSC' }, operator: { ar: 'إم إس سي', en: 'MSC' }, origin: { ar: 'بيريه', en: 'Piraeus' }, lastPort: { ar: 'بيريه', en: 'Piraeus' }, nextPort: { ar: 'الإسكندرية', en: 'Alexandria' }, draftM: 14.2, headingDeg: 318, speedKn: 11.5, flagCode: 'LR', originCountry: { ar: 'اليونان', en: 'Greece' }, destCountry: { ar: 'مصر', en: 'Egypt' }, transitCountries: ['اليونان', 'قبرص'] },
  { imo: '9619907', mmsi: '219018452', callSign: 'OYJB2', flag: { ar: 'الدنمارك', en: 'Denmark' }, type: { ar: 'سفينة حاويات', en: 'Container ship' }, gt: 89450, dwt: 95000,
    owner: { ar: 'ميرسك', en: 'Maersk' }, operator: { ar: 'ميرسك لاين', en: 'Maersk Line' }, origin: { ar: 'بورت سعيد', en: 'Port Said' }, lastPort: { ar: 'دمياط', en: 'Damietta' }, nextPort: { ar: 'الإسكندرية', en: 'Alexandria' }, draftM: 12.8, headingDeg: 265, speedKn: 9.4, flagCode: 'DK', originCountry: { ar: 'مصر', en: 'Egypt' }, destCountry: { ar: 'مصر', en: 'Egypt' }, transitCountries: [] },
  { imo: '9397843', mmsi: '228023700', callSign: 'FLSU', flag: { ar: 'فرنسا', en: 'France' }, type: { ar: 'سفينة حاويات', en: 'Container ship' }, gt: 121000, dwt: 131000,
    owner: { ar: 'سي إم إيه سي جي إم', en: 'CMA CGM' }, operator: { ar: 'سي إم إيه سي جي إم', en: 'CMA CGM' }, origin: { ar: 'مرسيليا', en: 'Marseille' }, lastPort: { ar: 'بيريه', en: 'Piraeus' }, nextPort: { ar: 'بيروت', en: 'Beirut' }, draftM: 13.5, headingDeg: 130, speedKn: 0, flagCode: 'FR', originCountry: { ar: 'اليونان', en: 'Greece' }, destCountry: { ar: 'لبنان', en: 'Lebanon' }, transitCountries: ['إيطاليا', 'اليونان'] },
  { imo: '9783468', mmsi: '477133900', callSign: 'VRLK7', flag: { ar: 'هونج كونج', en: 'Hong Kong' }, type: { ar: 'سفينة حاويات', en: 'Container ship' }, gt: 141800, dwt: 146000,
    owner: { ar: 'كوسكو', en: 'COSCO' }, operator: { ar: 'كوسكو شيبينج', en: 'COSCO Shipping' }, origin: { ar: 'شنغهاي', en: 'Shanghai' }, lastPort: { ar: 'جدة', en: 'Jeddah' }, nextPort: { ar: 'الإسكندرية', en: 'Alexandria' }, draftM: 14.6, headingDeg: 155, speedKn: 0, flagCode: 'HK', originCountry: { ar: 'السعودية', en: 'Saudi Arabia' }, destCountry: { ar: 'مصر', en: 'Egypt' }, transitCountries: ['سنغافورة', 'السعودية'] },
  { imo: '9492730', mmsi: '416441000', callSign: 'BLBD', flag: { ar: 'تايوان', en: 'Taiwan' }, type: { ar: 'سفينة حاويات', en: 'Container ship' }, gt: 104000, dwt: 104500,
    owner: { ar: 'إيفرجرين', en: 'Evergreen' }, operator: { ar: 'إيفرجرين لاين', en: 'Evergreen Line' }, origin: { ar: 'كاوهسيونج', en: 'Kaohsiung' }, lastPort: { ar: 'بورت سعيد', en: 'Port Said' }, nextPort: { ar: 'الإسكندرية', en: 'Alexandria' }, draftM: 12.4, headingDeg: 300, speedKn: 0, flagCode: 'TW', originCountry: { ar: 'مصر', en: 'Egypt' }, destCountry: { ar: 'مصر', en: 'Egypt' }, transitCountries: [] },
  { imo: '9506083', mmsi: '218795000', callSign: 'DHAK2', flag: { ar: 'ألمانيا', en: 'Germany' }, type: { ar: 'سفينة حاويات', en: 'Container ship' }, gt: 118900, dwt: 124000,
    owner: { ar: 'هاباج لويد', en: 'Hapag-Lloyd' }, operator: { ar: 'هاباج لويد', en: 'Hapag-Lloyd' }, origin: { ar: 'هامبورج', en: 'Hamburg' }, lastPort: { ar: 'هامبورج', en: 'Hamburg' }, nextPort: { ar: 'الإسكندرية', en: 'Alexandria' }, draftM: 13.1, headingDeg: 318, speedKn: 14, flagCode: 'DE', originCountry: { ar: 'ألمانيا', en: 'Germany' }, destCountry: { ar: 'مصر', en: 'Egypt' }, transitCountries: ['إسبانيا', 'مالطا'] },
  // the long one: Panama flag, in from Shanghai through the Suez approach
  { imo: '9708318', mmsi: '371204000', callSign: '3FQK9', flag: { ar: 'بنما', en: 'Panama' }, type: { ar: 'سفينة حاويات', en: 'Container ship' }, gt: 165400, dwt: 172000,
    owner: { ar: 'إم إس سي', en: 'MSC' }, operator: { ar: 'إم إس سي', en: 'MSC' }, origin: { ar: 'شنغهاي', en: 'Shanghai' }, lastPort: { ar: 'سنغافورة', en: 'Singapore' }, nextPort: { ar: 'الإسكندرية', en: 'Alexandria' }, draftM: 15.1, headingDeg: 335, speedKn: 15, flagCode: 'PA', originCountry: { ar: 'الصين', en: 'China' }, destCountry: { ar: 'مصر', en: 'Egypt' }, transitCountries: ['سنغافورة', 'السعودية'] }
];

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

function containerNumber(rand: () => number, i: number): string {
  const owners = ['MSKU', 'MSCU', 'CMAU', 'COSU', 'EGHU', 'HLXU', 'ONEU'];
  const owner = owners[Math.floor(rand() * owners.length)] ?? 'MSKU';
  return owner + pad(1000000 + i * 7919, 7);
}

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
    const eta = now - v.daysAgo * DAY_MS;
    const alongside = v.status !== 'expected';
    const facts = VESSEL_FACTS[i % VESSEL_FACTS.length] ?? VESSEL_FACTS[0]!;
    // still at sea: the miles left are the hours left at the seeded speed
    const hoursLeft = Math.max(0, (eta - now) / 3600_000);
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
      updatedAt: new Date(now).toISOString(),
      imo: facts.imo,
      mmsi: facts.mmsi,
      callSign: facts.callSign,
      flag: facts.flag,
      flagCode: facts.flagCode,
      originCountry: facts.originCountry,
      destCountry: facts.destCountry,
      transitCountries: facts.transitCountries,
      type: facts.type,
      gt: facts.gt,
      dwt: facts.dwt,
      owner: facts.owner,
      operator: facts.operator,
      origin: facts.origin,
      lastPort: facts.lastPort,
      nextPort: facts.nextPort,
      draftM: facts.draftM,
      headingDeg: facts.headingDeg,
      distanceNm: alongside ? 0 : Math.round(hoursLeft * facts.speedKn * 10) / 10,
      speedKn: alongside ? 0 : facts.speedKn,
      simulated: true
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
      trade: (rand() > 0.72 ? 'export' : rand() > 0.9 ? 'transshipment' : 'import') as Trade,
      commodity: (COMMODITIES[Math.floor(rand() * COMMODITIES.length)] ?? COMMODITIES[5]!).key,
      cargoValue: (() => {
        const c = COMMODITIES[Math.floor(rand() * COMMODITIES.length)] ?? COMMODITIES[5]!;
        return Math.round((c.perBox * (0.7 + rand() * 0.6)) / 100) * 100;
      })(),
      destCountry: (DESTINATIONS[Math.floor(rand() * DESTINATIONS.length)] ?? DESTINATIONS[0]!).country,
      dischargePort: (DESTINATIONS[Math.floor(rand() * DESTINATIONS.length)] ?? DESTINATIONS[0]!).port,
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
    // An Alexandria yard bills in جنيه; the published tariff is quoted in it.
    currency: 'EGP',
    freeDays: 5,
    rate20: 10,
    rate40: 20,
    dgMultiplier: 2,
    oogMultiplier: 1.5,
    source: { ar: 'تعريفة الإسكندرية والدخيلة المنشورة', en: 'Published Alexandria and El Dekheila tariff' },
    updatedAt: new Date(now).toISOString(),
    updatedBy: 'system'
  };

  // Warehouses: goods inside, each entry with the document it came in on.
  const warehouses: Warehouse[] = [
    {
      id: 'WH-001',
      name: { ar: 'مستودع البضائع العامة', en: 'General cargo warehouse' },
      zone: { ar: 'المنطقة الشمالية — جوه البوابة', en: 'North zone, inside the gate' },
      areaM2: 4200,
      capacityM3: 18000,
      managerStaffId: 'ST-002',
      items: [
        { id: 'WI-001', description: { ar: 'شاي معبأ', en: 'Packed tea' }, qty: 840, unit: { ar: 'كرتونة', en: 'cartons' }, volumeM3: 1260, customer: CUSTOMERS[0] ?? { ar: '', en: '' }, inAt: new Date(now - 6 * DAY_MS).toISOString() },
        { id: 'WI-002', description: { ar: 'سيراميك', en: 'Ceramic tiles' }, qty: 120, unit: { ar: 'طبليّة', en: 'pallets' }, volumeM3: 2880, customer: CUSTOMERS[3] ?? { ar: '', en: '' }, inAt: new Date(now - 11 * DAY_MS).toISOString() },
        { id: 'WI-003', description: { ar: 'ورق طباعة', en: 'Printing paper' }, qty: 60, unit: { ar: 'رول', en: 'rolls' }, volumeM3: 940, customer: CUSTOMERS[6] ?? { ar: '', en: '' }, inAt: new Date(now - 2 * DAY_MS).toISOString() }
      ]
    },
    {
      id: 'WH-002',
      name: { ar: 'مستودع مبرد', en: 'Cold store' },
      zone: { ar: 'المنطقة الشرقية — جنب الأرصفة', en: 'East zone, beside the berths' },
      areaM2: 1600,
      capacityM3: 6000,
      managerStaffId: 'ST-017',
      items: [
        { id: 'WI-004', description: { ar: 'دواجن مجمدة', en: 'Frozen poultry' }, qty: 420, unit: { ar: 'كرتونة', en: 'cartons' }, volumeM3: 1680, customer: CUSTOMERS[1] ?? { ar: '', en: '' }, inAt: new Date(now - 4 * DAY_MS).toISOString() },
        { id: 'WI-005', description: { ar: 'موالح', en: 'Citrus' }, qty: 300, unit: { ar: 'صندوق', en: 'crates' }, volumeM3: 720, customer: CUSTOMERS[4] ?? { ar: '', en: '' }, inAt: new Date(now - 1 * DAY_MS).toISOString() }
      ]
    },
    {
      id: 'WH-003',
      name: { ar: 'مستودع المواد الخطرة', en: 'Dangerous goods store' },
      zone: { ar: 'المنطقة الجنوبية — معزول', en: 'South zone, isolated' },
      areaM2: 900,
      capacityM3: 2400,
      managerStaffId: 'ST-016',
      items: [
        { id: 'WI-006', description: { ar: 'دهانات صناعية', en: 'Industrial paint' }, qty: 210, unit: { ar: 'برميل', en: 'drums' }, volumeM3: 630, customer: CUSTOMERS[2] ?? { ar: '', en: '' }, inAt: new Date(now - 8 * DAY_MS).toISOString() }
      ]
    },
    {
      id: 'WH-004',
      name: { ar: 'مستودع الترانزيت', en: 'Transit shed' },
      zone: { ar: 'المنطقة الغربية — عند البوابة', en: 'West zone, at the gate' },
      areaM2: 2800,
      capacityM3: 11000,
      managerStaffId: 'ST-003',
      items: [
        { id: 'WI-007', description: { ar: 'قطع غيار', en: 'Spare parts' }, qty: 90, unit: { ar: 'طبليّة', en: 'pallets' }, volumeM3: 540, customer: CUSTOMERS[5] ?? { ar: '', en: '' }, inAt: new Date(now - 3 * DAY_MS).toISOString() }
      ]
    }
  ];

  const warehouseMoves: WarehouseMove[] = warehouses.flatMap((w, wi) =>
    w.items.map((item, ii) => {
      const person = staff[(wi * 5 + ii) % staff.length] ?? staff[0];
      return {
        id: 'WM-' + pad(wi * 10 + ii + 1, 4),
        warehouseId: w.id,
        kind: 'in' as const,
        docNo: 'DOC-' + pad(4200 + wi * 10 + ii, 5),
        description: item.description,
        qty: item.qty,
        volumeM3: item.volumeM3,
        customer: item.customer,
        at: item.inAt,
        staffId: person ? person.id : 'ST-001',
        staffName: person ? person.name : { ar: 'أمين المخزن', en: 'Storekeeper' }
      };
    })
  );

  // The two ships still at sea are loaded: their import boxes sit on board
  // until they berth, which is what the cargo view reads.
  const inbound = vessels.filter((v) => v.status === 'expected');
  inbound.forEach((v, k) => {
    const slice = containers.filter((c) => !inbound.some((x) => x.id === c.vesselId)).slice(k * 32, k * 32 + 32);
    slice.forEach((c) => {
      c.vesselId = v.id;
      c.trade = 'import';
      c.status = c.status === 'delivered' ? 'on_quay' : c.status;
      c.position = null;
    });
  });

  return { containers, vessels, staff, moves, services, tariff, warehouses, warehouseMoves };
}

/* ---------------- store ---------------- */
// One key per collection, one version stamp. A write saves only the collection
// it changed and bumps the stamp; any instance holding an older stamp reloads
// before it answers, so two serverless instances cannot drift apart for long.
type Collections = YardData;

// With a database configured the records live in the `saha` schema, as rows
// with the foreign keys between them; the key-value store stays as the fallback
// for a machine with no database, which is how the tests run.
const kv: Kv | null = pgstore.enabled ? null : kvFromEnv();
const K = {
  containers: 'yard:containers',
  vessels: 'yard:vessels',
  staff: 'yard:staff',
  moves: 'yard:moves',
  services: 'yard:services',
  tariff: 'yard:tariff',
  warehouses: 'yard:warehouses',
  warehouseMoves: 'yard:warehouse-moves',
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

const COLLECTION: Record<string, string> = {
  [K.containers]: 'containers',
  [K.vessels]: 'vessels',
  [K.staff]: 'staff',
  [K.moves]: 'moves',
  [K.services]: 'services',
  [K.tariff]: 'tariff',
  [K.warehouses]: 'warehouses',
  [K.warehouseMoves]: 'warehouseMoves'
};

function save(key: string, value: unknown): void {
  if (pgstore.enabled) {
    const name = COLLECTION[key];
    if (!name) return;
    track(pgstore.saveCollection(name, value as unknown[]).catch((e: unknown) =>
      console.error('yard: save ' + name + ' failed', e instanceof Error ? e.message : e)));
    return;
  }
  if (!kv) return;
  track(kv.set(key, JSON.stringify(value))
    .then(() => kv.incr(K.version))
    .catch((e: unknown) => console.error('yard: save ' + key + ' failed', e instanceof Error ? e.message : e)));
}

/** Reload from the shared store when another instance has written since we read. */
// One load per position, kept for a moment: a burst of calls on one screen is
// one read, and a position never sees another position's rows.
const pgCache = new Map<string, { at: number; data: Collections }>();
const PG_TTL_MS = 800;
let lastPgLoad = 0;

export async function hydrate(force = false): Promise<void> {
  if (pgstore.enabled) {
    const who = pgstore.currentPosition();
    const hit = pgCache.get(who);
    if (!force && hit && Date.now() - hit.at < PG_TTL_MS) { data = hit.data; return; }
    const loaded = await pgstore.loadAll();
    if (!loaded.tariff) throw new Error('yard: no tariff in the database');
    const next: Collections = {
      containers: loaded.containers,
      vessels: loaded.vessels,
      staff: loaded.staff,
      moves: loaded.moves,
      services: loaded.services,
      tariff: loaded.tariff,
      warehouses: loaded.warehouses,
      warehouseMoves: loaded.warehouseMoves
    };
    pgCache.set(who, { at: Date.now(), data: next });
    data = next;
    if (loaded.seq > seq) seq = loaded.seq;
    lastPgLoad = Date.now();
    return;
  }
  if (!kv) return;
  const stamp = await kv.get(K.version).catch(() => null);
  if (!force && stamp && stamp === seenVersion) return;
  const [containers, vessels, staff, moves, services, tariff, warehouses, warehouseMoves, savedSeq] = await Promise.all([
    kv.get(K.containers), kv.get(K.vessels), kv.get(K.staff), kv.get(K.moves),
    kv.get(K.services), kv.get(K.tariff), kv.get(K.warehouses), kv.get(K.warehouseMoves), kv.get(K.seq)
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
    tariff: parse(tariff, data.tariff),
    warehouses: parse(warehouses, data.warehouses),
    warehouseMoves: parse(warehouseMoves, data.warehouseMoves)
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
  // A database that already holds the yard is never overwritten by a seed.
  if (pgstore.enabled) { pgCache.clear(); return; }
  if (!kv) return;
  save(K.containers, data.containers);
  save(K.vessels, data.vessels);
  save(K.staff, data.staff);
  save(K.moves, data.moves);
  save(K.services, data.services);
  save(K.tariff, data.tariff);
  save(K.warehouses, data.warehouses);
  save(K.warehouseMoves, data.warehouseMoves);
}

export function nextId(prefix: string): string {
  seq += 1;
  if (pgstore.enabled) track(pgstore.bumpCounter().catch(() => undefined));
  else if (kv) track(kv.incr(K.seq).catch(() => undefined));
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
  save(K.warehouses, data.warehouses);
  save(K.warehouseMoves, data.warehouseMoves);
}

export function findWarehouse(id: string): Warehouse | null {
  return data.warehouses.find((w) => w.id === id) ?? null;
}

export function saveWarehouse(next: Warehouse): void {
  const at = data.warehouses.findIndex((w) => w.id === next.id);
  if (at >= 0) data.warehouses[at] = next;
  else data.warehouses.push(next);
  save(K.warehouses, data.warehouses);
}

export function addWarehouseMove(move: WarehouseMove): void {
  data.warehouseMoves.push(move);
  save(K.warehouseMoves, data.warehouseMoves);
}

export function warehouseMovesOf(id: string): WarehouseMove[] {
  return data.warehouseMoves.filter((m) => m.warehouseId === id).sort((a, b) => b.at.localeCompare(a.at));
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
  if (pgstore.enabled) {
    audit.useWriter((input) => pgstore.writeAudit(input));
    return;
  }
  audit.onAppend((entry) => {
    if (!kv) return;
    track(kv.set(K.audit + ':' + entry.seq, JSON.stringify(entry)).catch(() => undefined));
  });
}

let auditLoadedAt = 0;

/** The trail is read from the database on demand, so a cold instance shows the
 *  chain that exists rather than an empty page. */
export async function ensureAuditLoaded(force = false): Promise<void> {
  if (!pgstore.enabled) return;
  if (!force && Date.now() - auditLoadedAt < 5000) return;
  await hydrateAudit();
  auditLoadedAt = Date.now();
}

export async function hydrateAudit(): Promise<void> {
  if (pgstore.enabled) {
    const saved = await pgstore.loadAudit();
    if (saved.length) audit.restore(saved);
    return;
  }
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

export function savePhoto(id: string, mimeType: string, base64: string, meta?: { filename?: string; size?: number; at?: string; by?: string }): void {
  photoCache.set(id, { mimeType, base64 });
  if (pgstore.enabled) return; // files live in object storage, recorded by the API
  if (!kv) return;
  track(kv.set('yard:photo:' + id, JSON.stringify({ mimeType, base64 }))
    .catch((e: unknown) => console.error('yard: photo save failed', e instanceof Error ? e.message : e)));
}

export async function loadPhoto(id: string): Promise<{ mimeType: string; base64: string } | null> {
  const cached = photoCache.get(id);
  if (cached) return cached;
  if (pgstore.enabled) return null; // read back through the attachments API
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
