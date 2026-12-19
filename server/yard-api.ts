// The yard's HTTP surface. Every figure the screens show is computed here from
// the records, never stored twice: the storage clock, the invoices, the alerts
// and the productivity board all read the same moves and the same tariff.
import type { Express, Request, Response } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import * as yard from './yard.ts';
import * as pgstore from './pg.ts';
import * as storage from './storage.ts';
import type { Charge, Container, Invoice, Move, Role, Staff, Tariff, Vessel } from './yard.ts';
import { auth, permit, actor, currentSession, signedToken, readSignedToken, checkPassword, createSession, publicUser, findUser, SESSION_TTL_SECONDS } from './session.ts';
import * as audit from './audit.ts';
import { limiter, sniffType, safeFilename, V, bad } from './security.ts';

const MAX_PHOTOS = 6;
export const FILE_KINDS = ['photo', 'bill_of_lading', 'delivery_order', 'customs_release', 'eir', 'invoice', 'damage_report', 'other'] as const;
type FileKind = (typeof FILE_KINDS)[number];
const SUBJECTS = ['container', 'vessel', 'warehouse', 'invoice', 'move'] as const;
const MAX_FILE_BYTES = storage.MAX_FILE_BYTES;
const MAX_PHOTO_BYTES = 900 * 1024;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PHOTO_BYTES, files: MAX_PHOTOS } });

const prop = (value: unknown, key: string): unknown =>
  value && typeof value === 'object' ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;

const now = () => Date.now();

/** Midnight to midnight in the yard's own timezone, as instants: the drawer is
 *  counted for the day the people working it would call today. */
function zoneOffsetMinutes(tz: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(new Date(at));
  const name = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+0';
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name);
  if (!m) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

function cairoDay(at: number): { from: string; to: string } {
  const tz = 'Africa/Cairo';
  const offset = zoneOffsetMinutes(tz, at) * 60_000;
  const local = at + offset;
  const start = Math.floor(local / 86_400_000) * 86_400_000;
  return { from: new Date(start - offset).toISOString(), to: new Date(start - offset + 86_400_000).toISOString() };
}

function recordTrail(input: Parameters<typeof audit.append>[0]) {
  return audit.append(input).catch((e: unknown) => console.error('audit append failed', e instanceof Error ? e.message : e));
}

/* ---------------- serializers ---------------- */
const bi = (v: yard.Bi) => ({ ar: v.ar, en: v.en });

export type ContainerSummary = {
  id: string;
  number: string;
  size: 20 | 40;
  trade: string;
  isoType: string;
  line: yard.Bi;
  customer: yard.Bi;
  status: yard.ContainerStatus;
  position: yard.YardPosition | null;
  dg: boolean;
  oog: boolean;
  condition: 'good' | 'damaged';
  vessel: { id: string; name: string } | null;
  dischargedAt: string;
  gateOutAt: string | null;
  days: number;
  freeDays: number;
  daysLeft: number;
  billableDays: number;
  amount: number;
  currency: 'USD' | 'EGP';
};

function vesselRef(id: string | null): { id: string; name: string } | null {
  if (!id) return null;
  const v = yard.findVessel(id);
  return v ? { id: v.id, name: v.name } : null;
}

function summarize(c: Container, t: Tariff, at: number): ContainerSummary {
  const charge = yard.storageCharge(c, t, at);
  return {
    id: c.id,
    number: c.number,
    size: c.size,
    trade: c.trade ?? 'import',
    isoType: c.isoType,
    line: bi(c.line),
    customer: bi(c.customer),
    status: c.status,
    position: c.position,
    dg: c.dg,
    oog: c.oog,
    condition: c.condition,
    vessel: vesselRef(c.vesselId),
    dischargedAt: c.dischargedAt,
    gateOutAt: c.gateOutAt,
    days: charge.days,
    freeDays: charge.freeDays,
    daysLeft: charge.freeDays - charge.days,
    billableDays: charge.billableDays,
    amount: charge.amount,
    currency: charge.currency
  };
}

function moveOut(m: Move) {
  return { id: m.id, kind: m.kind, at: m.at, staffId: m.staffId, staffName: m.staffName, position: m.position, docNo: m.docNo, note: m.note, signatureName: m.signatureName };
}

function detail(c: Container, t: Tariff, at: number) {
  const charge = yard.storageCharge(c, t, at);
  return {
    ...summarize(c, t, at),
    blNo: c.blNo,
    acid: c.acid,
    sealNo: c.sealNo,
    grossKg: c.grossKg,
    damageNote: c.damageNote,
    releasedTo: c.releasedTo,
    invoiceNo: c.invoiceNo,
    photos: c.photos.map((p) => ({ id: p.id, filename: p.filename, mimeType: p.mimeType, size: p.size, at: p.at, by: p.by })),
    moves: yard.movesOf(c.id).map(moveOut),
    charge,
    invoice: yard.containerInvoice(c, t, at),
    tariff: t
  };
}

const sizeClassOf = (c: Container): string => {
  const iso = c.isoType.toUpperCase();
  if (iso.endsWith('R1') || iso.startsWith('22R') || iso.startsWith('42R') || iso.startsWith('45R')) return 'reefer';
  if (iso.startsWith('45G')) return '40HC';
  if (iso.startsWith('22P') || iso.startsWith('42P')) return 'flat';
  return c.size === 40 ? '40' : '20';
};

function vesselOut(v: Vessel, at: number) {
  const containers = yard.snapshot().containers.filter((c) => c.vesselId === v.id);
  const invoice = yard.vesselInvoice(v, yard.snapshot().services);
  return {
    id: v.id,
    name: v.name,
    voyage: v.voyage,
    callNo: v.callNo,
    agent: v.agent,
    berth: v.berth,
    eta: v.eta,
    ata: v.ata,
    atd: v.atd,
    status: v.status,
    imo: v.imo,
    mmsi: v.mmsi,
    callSign: v.callSign,
    flag: v.flag,
    flagCode: v.flagCode,
    originCountry: v.originCountry,
    destCountry: v.destCountry,
    transitCountries: v.transitCountries,
    type: v.type,
    gt: v.gt,
    dwt: v.dwt,
    owner: v.owner,
    operator: v.operator,
    origin: v.origin,
    lastPort: v.lastPort,
    nextPort: v.nextPort,
    draftM: v.draftM,
    headingDeg: v.headingDeg,
    distanceNm: v.distanceNm,
    speedKn: v.speedKn,
    simulated: v.simulated,
    containers: containers.length,
    inYard: containers.filter((c) => c.status === 'in_yard' || c.status === 'pending').length,
    /* what a planner asks first: how many boxes, of what size, going where */
    breakdown: {
      bySize: [20, 40].map((size) => ({ size, count: containers.filter((c) => c.size === size).length })),
      byTrade: (['import', 'export', 'transshipment'] as const).map((trade) => ({
        trade, count: containers.filter((c) => c.trade === trade).length
      })),
      byStatus: (['on_quay', 'in_yard', 'pending', 'delivered'] as const).map((status) => ({
        status, count: containers.filter((c) => c.status === status).length
      })),
      dg: containers.filter((c) => c.dg).length,
      reefer: containers.filter((c) => c.isoType.startsWith('22R') || c.isoType.startsWith('42R') || c.isoType.startsWith('45R')).length,
      damaged: containers.filter((c) => c.condition === 'damaged').length,
      movesPlanned: containers.length * 2,
      movesDone: yard.snapshot().moves.filter((m) => m.containerId && containers.some((c) => c.id === m.containerId)).length
    },
    /* what the ship is carrying, and what it is worth */
    cargo: (() => {
      const tonnes = (list: Container[]) => Math.round(list.reduce((sum, c) => sum + c.grossKg, 0) / 100) / 10;
      const value = (list: Container[]) => Math.round(list.reduce((sum, c) => sum + (c.cargoValue || 0), 0));
      const trade = (t: string) => containers.filter((c) => (c.trade ?? 'import') === t);
      const classes = ['20', '40', '40HC', 'reefer', 'flat'];
      const commodityKeys = [...new Set(containers.map((c) => c.commodity || 'general'))];
      return {
        currency: 'USD',
        total: { count: containers.length, tonnes: tonnes(containers), value: value(containers) },
        byTrade: (['import', 'export', 'transshipment'] as const).map((t) => {
          const list = trade(t);
          return {
            trade: t, count: list.length, tonnes: tonnes(list), value: value(list),
            waiting: t === 'export' ? list.filter((c) => c.status === 'on_quay' || c.status === 'pending').length : 0
          };
        }),
        bySizeClass: classes.map((k) => {
          const list = containers.filter((c) => sizeClassOf(c) === k);
          return { sizeClass: k, count: list.length, value: value(list), tonnes: tonnes(list) };
        }),
        byCommodity: commodityKeys.map((k) => {
          const list = containers.filter((c) => (c.commodity || 'general') === k);
          return { commodity: k, count: list.length, tonnes: tonnes(list), value: value(list) };
        }).sort((a, b) => b.value - a.value)
      };
    })(),
    boxList: containers.slice(0, 40).map((c) => ({
      id: c.id, number: c.number, size: c.size, trade: c.trade, status: c.status,
      position: c.position, dg: c.dg, condition: c.condition
    })),
    services: yard.snapshot().services.filter((s) => s.vesselId === v.id).map((s) => ({
      id: s.id, kind: s.kind, provider: s.provider, staffId: s.staffId, qty: s.qty, unitPrice: s.unitPrice, currency: s.currency, at: s.at, note: s.note
    })),
    invoice,
    generatedAt: new Date(at).toISOString()
  };
}

const staffOut = (s: Staff, moves: Move[]) => {
  const today = moves.filter((m) => m.staffId === s.id);
  const paid = s.payBasis === 'move' ? today.length * s.rate : s.payBasis === 'day' ? s.rate : s.rate;
  return {
    id: s.id,
    name: s.name,
    position: s.position,
    shift: s.shift,
    payBasis: s.payBasis,
    rate: s.rate,
    phone: s.phone,
    active: s.active,
    movesToday: today.length,
    lastMoveAt: today.length ? today[today.length - 1]?.at ?? null : null,
    payToday: paid
  };
};

const capacityTeu = (): number => {
  const blocks = 4;
  const rows = 24;
  const tiers = 4;
  return blocks * rows * tiers * 2; // a slot holds one 40ft box (2 TEU) at most
};

function occupancy(t: Tariff) {
  const blocks = ['A', 'B', 'C', 'D'];
  const used = yard.snapshot().containers.filter((c) => c.position && (c.status === 'in_yard' || c.status === 'pending'));
  return blocks.map((block) => {
    const inBlock = used.filter((c) => c.position?.block === block);
    const slots = 24 * 4;
    const teu = inBlock.reduce((sum, c) => sum + (c.size === 40 ? 2 : 1), 0);
    return {
      block,
      slots,
      used: inBlock.length,
      teu,
      capacityTeu: slots * 2,
      percent: Math.round((inBlock.length / slots) * 100)
    };
  });
}

/* ---------------- manifest import: columns from a spreadsheet ---------------- */
const COLUMN_ALIASES: Record<string, string[]> = {
  number: ['container', 'container no', 'container number', 'cntr', 'حاوية', 'رقم الحاوية', 'رقم الكنتر', 'الكنتر'],
  size: ['size', 'ft', 'feet', 'المقاس', 'قدم', 'الطول'],
  isoType: ['type', 'iso', 'iso type', 'النوع', 'نوع الحاوية'],
  line: ['line', 'carrier', 'shipping line', 'الخط', 'الخط الملاحي', 'الخط الملاحى'],
  blNo: ['bl', 'b/l', 'bl no', 'bill of lading', 'بوليصة', 'رقم البوليصة'],
  customer: ['customer', 'consignee', 'importer', 'العميل', 'المرسل اليه', 'المستورد'],
  dg: ['dg', 'dangerous', 'hazard', 'خطر', 'مواد خطرة'],
  oog: ['oog', 'out of gauge', 'خارج المقاس'],
  grossKg: ['weight', 'kg', 'gross', 'gross weight', 'الوزن'],
  sealNo: ['seal', 'seal no', 'الرصاص', 'رقم الرصاص']
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

function mapColumns(headers: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  headers.forEach((header, index) => {
    const key = norm(header);
    for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
      if (out[field] !== undefined) continue;
      if (aliases.some((a) => norm(a) === key)) out[field] = index;
    }
  });
  return out;
}

type ParsedRow = {
  rowNo: number;
  status: 'ok' | 'error';
  errors: string[];
  data: {
    number: string;
    size: 20 | 40;
    isoType: string;
    line: string;
    blNo: string;
    customer: string;
    dg: boolean;
    oog: boolean;
    grossKg: number;
    sealNo: string;
  };
};

const yes = (value: string) => /^(1|y|yes|true|dg|خطر|نعم|أيوة|ايوه)$/i.test(value.trim());

function parseRows(headers: string[], rows: string[][], known: Set<string>): { rows: ParsedRow[]; unknownColumns: string[]; summary: { ok: number; error: number } } {
  const columns = mapColumns(headers);
  const mapped = new Set(Object.values(columns));
  const unknownColumns = headers.filter((h, i) => !mapped.has(i) && h.trim() !== '');
  const cell = (row: string[], field: string): string => {
    const index = columns[field];
    if (index === undefined) return '';
    return (row[index] ?? '').trim();
  };
  const out: ParsedRow[] = [];
  rows.forEach((row, i) => {
    if (row.every((c) => !c || !c.trim())) return;
    const number = cell(row, 'number').toUpperCase().replace(/[\s-]/g, '');
    const errors: string[] = [];
    if (!/^[A-Z]{4}\d{7}$/.test(number)) errors.push('container_number');
    if (known.has(number)) errors.push('duplicate');
    const sizeRaw = cell(row, 'size').replace(/[^0-9]/g, '');
    const size: 20 | 40 = sizeRaw === '40' ? 40 : 20;
    const gross = Number(cell(row, 'grossKg').replace(/[^0-9.]/g, ''));
    out.push({
      rowNo: i + 2,
      status: errors.length ? 'error' : 'ok',
      errors,
      data: {
        number,
        size,
        isoType: cell(row, 'isoType') || (size === 40 ? '42G1' : '22G1'),
        line: cell(row, 'line') || '—',
        blNo: cell(row, 'blNo'),
        customer: cell(row, 'customer') || '—',
        dg: yes(cell(row, 'dg')),
        oog: yes(cell(row, 'oog')),
        grossKg: Number.isFinite(gross) && gross > 0 ? Math.round(gross) : size === 40 ? 22000 : 14000,
        sealNo: cell(row, 'sealNo')
      }
    });
  });
  return {
    rows: out,
    unknownColumns: [...new Set(unknownColumns)].slice(0, 8),
    summary: { ok: out.filter((r) => r.status === 'ok').length, error: out.filter((r) => r.status === 'error').length }
  };
}

/* ---------------- registration ---------------- */
export function registerYardApi(app: Express): void {
  const api = limiter({ windowMs: 60_000, max: 900, name: 'yard' });
  const write = limiter({ windowMs: 60_000, max: 240, name: 'yard-write' });

  /* ----- auth ----- */
  const loginLimit = limiter({ windowMs: 10 * 60_000, max: 20, name: 'login' });

  app.post('/api/auth/login', loginLimit, (req, res) => {
    const email = V.text(prop(req.body, 'email'), { max: 120 });
    const password = V.text(prop(req.body, 'password'), { max: 200 });
    if (!email || !password) return bad(res, 'invalid_credentials', 'Enter your email and password');
    const user = checkPassword(email, password);
    if (!user) {
      void recordTrail({ actor: String(email).slice(0, 60), action: 'login_failed', subject: 'auth', detail: null });
      return res.status(401).json({ error: 'invalid_credentials', message: 'Email or password is wrong' });
    }
    const token = createSession(user);
    const secure = req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0] === 'https';
    res.setHeader('Set-Cookie', 'pg_session=' + token + '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' + SESSION_TTL_SECONDS + (secure ? '; Secure' : ''));
    void recordTrail({ actor: user.username, action: 'login_ok', subject: 'auth', detail: { role: user.role } });
    return res.json({ user: publicUser(user), sessionTtlMinutes: Math.round(SESSION_TTL_SECONDS / 60) });
  });

  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Set-Cookie', 'pg_session=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0');
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const session = currentSession(req);
    if (!session) return res.json({ user: null });
    const user = { username: session.username, role: session.role, name: session.name };
    return res.json({ user });
  });

  /* ----- dashboard ----- */
  app.get('/api/dashboard', auth('manager', 'supervisor', 'clerk', 'accountant'), api, (req, res) => {
    const at = now();
    const t = yard.snapshot().tariff;
    const all = yard.snapshot().containers;
    const inYard = all.filter((c) => c.status === 'in_yard' || c.status === 'pending');
    const chargeOf = (c: Container) => yard.storageCharge(c, t, at);
    const accruingToday = inYard.reduce((sum, c) => sum + chargeOf(c).rate, 0);
    const accruedTotal = all.reduce((sum, c) => sum + chargeOf(c).amount, 0);
    const expiring = inYard
      .map((c) => summarize(c, t, at))
      .filter((c) => c.daysLeft <= 2)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 6);
    const todayMoves = yard.movesToday(at);
    const byPosition = new Map<string, number>();
    for (const m of todayMoves) byPosition.set(m.position, (byPosition.get(m.position) ?? 0) + 1);
    const customers = new Map<string, { name: yard.Bi; containers: number; amount: number }>();
    for (const c of inYard) {
      const key = c.customer.ar;
      const row = customers.get(key) ?? { name: c.customer, containers: 0, amount: 0 };
      row.containers += 1;
      row.amount += chargeOf(c).amount;
      customers.set(key, row);
    }
    // A day-by-day series for the charts: moves made, boxes out, and the money
    // the storage clock added that day.
    const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    const today = yard.cairoDayStart(at);
    const trend = Array.from({ length: 14 }, (_, i) => {
      const ms = today - (13 - i) * yard.DAY_MS;
      return { date: dayKey(ms), moves: 0, gateOuts: 0, revenue: 0 };
    });
    const byDate = new Map(trend.map((d) => [d.date, d]));
    for (const m of yard.snapshot().moves) {
      const row = byDate.get(dayKey(yard.cairoDayStart(m.at)));
      if (!row) continue;
      row.moves += 1;
      if (m.kind === 'gate_out') row.gateOuts += 1;
    }
    for (const c of all) {
      for (const line of chargeOf(c).lines) {
        if (line.free) continue;
        const row = byDate.get(line.date);
        if (row) row.revenue += line.amount;
      }
    }
    const monthStart = new Date(Date.UTC(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth(), 1)).getTime();
    const monthRevenue = trend.filter((d) => new Date(d.date + 'T00:00:00Z').getTime() >= monthStart).reduce((sum, d) => sum + d.revenue, 0);
    const vessels = yard.snapshot().vessels;
    res.json({
      containers: {
        total: all.length,
        onQuay: all.filter((c) => c.status === 'on_quay').length,
        inYard: all.filter((c) => c.status === 'in_yard').length,
        pending: all.filter((c) => c.status === 'pending').length,
        delivered: all.filter((c) => c.status === 'delivered').length
      },
      yard: {
        capacityTeu: capacityTeu(),
        usedTeu: inYard.reduce((sum, c) => sum + (c.size === 40 ? 2 : 1), 0),
        blocks: occupancy(t)
      },
      money: {
        currency: t.currency,
        accruingToday,
        accruedTotal,
        invoiced: all.filter((c) => c.gateOutAt).reduce((sum, c) => sum + chargeOf(c).amount, 0),
        averagePerBox: inYard.length ? Math.round((accruedTotal / inYard.length) * 100) / 100 : 0
      },
      alerts: {
        freeEnding: inYard.filter((c) => {
          const left = t.freeDays - chargeOf(c).days;
          return left >= 0 && left <= 2;
        }).length,
        overdue: inYard.filter((c) => chargeOf(c).days > t.freeDays).length
      },
      vessels: {
        alongside: vessels.filter((v) => v.status === 'alongside' || v.status === 'working').length,
        expected: vessels.filter((v) => v.status === 'expected').length,
        completed: vessels.filter((v) => v.status === 'completed').length
      },
      today: {
        moves: todayMoves.length,
        gateOuts: todayMoves.filter((m) => m.kind === 'gate_out').length,
        byPosition: [...byPosition.entries()].map(([position, moves]) => ({ position, moves })).sort((a, b) => b.moves - a.moves)
      },
      expiring,
      topCustomers: [...customers.values()].sort((a, b) => b.amount - a.amount).slice(0, 5),
      month: { revenue: Math.round(monthRevenue * 100) / 100, boxes: inYard.length, delivered: all.filter((c) => c.gateOutAt).length },
      warehouses: (() => {
        const list = yard.snapshot().warehouses;
        const capacity = list.reduce((sum, w) => sum + w.capacityM3, 0);
        const used = list.reduce((sum, w) => sum + yard.warehouseUsage(w).used, 0);
        return {
          count: list.length,
          capacity: Math.round(capacity),
          used: Math.round(used),
          free: Math.round(capacity - used),
          percent: capacity ? Math.round((used / capacity) * 100) : 0
        };
      })(),
      trend,
      generatedAt: new Date(at).toISOString()
    });
  });

  /* ----- containers ----- */
  app.get('/api/containers', auth('manager', 'supervisor', 'clerk', 'accountant'), api, (req, res) => {
    const at = now();
    const t = yard.snapshot().tariff;
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const status = String(req.query.status ?? '');
    const trade = String(req.query.trade ?? '');
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(50, Math.max(5, Number(req.query.pageSize ?? 12) || 12));
    const counts: Record<string, number> = { all: 0, on_quay: 0, in_yard: 0, pending: 0, delivered: 0 };
    const all = yard.snapshot().containers.map((c) => summarize(c, t, at));
    for (const c of all) {
      counts.all = (counts.all ?? 0) + 1;
      counts[c.status] = (counts[c.status] ?? 0) + 1;
    }
    const filtered = all.filter((c) => {
      if (status && status !== 'all' && c.status !== status) return false;
      if (trade && trade !== 'all' && c.trade !== trade) return false;
      if (!q) return true;
      return (
        c.number.toLowerCase().includes(q) ||
        c.customer.ar.toLowerCase().includes(q) ||
        c.customer.en.toLowerCase().includes(q) ||
        c.line.ar.toLowerCase().includes(q) ||
        c.line.en.toLowerCase().includes(q) ||
        (c.position ? (c.position.block + '-' + c.position.row + '-' + c.position.tier).toLowerCase().includes(q) : false)
      );
    }).sort((a, b) => {
      // The boxes costing money today come first: that is what the yard is for.
      if (a.status === 'delivered' && b.status !== 'delivered') return 1;
      if (b.status === 'delivered' && a.status !== 'delivered') return -1;
      return b.days - a.days;
    });
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
    res.json({ containers: slice, count: filtered.length, page, pageSize, totalPages, counts });
  });

  app.get('/api/containers/:id', auth('manager', 'supervisor', 'clerk', 'accountant'), api, async (req, res) => {
    const c = yard.findContainer(String(req.params.id ?? ''));
    if (!c) return res.status(404).json({ error: 'not_found', message: 'Container not found' });
    const files = pgstore.enabled ? await pgstore.listAttachments('container', c.id).catch(() => []) : [];
    res.json({ container: detail(c, yard.snapshot().tariff, now()), files });
  });

  /* ---------------- files: any record, bytes in object storage ---------------- */
const fixName = (n: string) => { try { return Buffer.from(n, 'latin1').toString('utf8'); } catch { return n; } };
  app.post('/api/attachments', auth('manager', 'supervisor', 'clerk', 'accountant'), write, (req, res) => {
    upload.single('file')(req, res, async (err: unknown) => {
      if (err) {
        const tooBig = err instanceof Error && /limit/i.test(err.message);
        return res.status(tooBig ? 413 : 400).json({
          error: tooBig ? 'file_too_large' : 'upload_failed',
          message: tooBig ? 'The file is larger than 6 MB' : 'Upload rejected',
          maxBytes: MAX_FILE_BYTES
        });
      }
      if (!pgstore.enabled) {
        return res.status(503).json({ error: 'storage_unavailable', message: 'No file storage configured' });
      }
      const file = req.file;
      if (!file) return bad(res, 'no_files', 'No file in the request');
      const subjectType = V.oneOf(prop(req.body, 'subjectType'), SUBJECTS);
      const subjectId = V.text(prop(req.body, 'subjectId'), { max: 80 });
      const kind = (V.oneOf(prop(req.body, 'kind'), FILE_KINDS) ?? 'other') as FileKind;
      const note = V.text(prop(req.body, 'note'), { max: 300 }) ?? null;
      if (!subjectType || !subjectId) return bad(res, 'subject_required', 'Say which record the file belongs to');
      if (file.size > MAX_FILE_BYTES) {
        return res.status(413).json({ error: 'file_too_large', message: 'The file is larger than 6 MB', maxBytes: MAX_FILE_BYTES });
      }
      const sniffed = sniffType(file.buffer);
      const mimeType = sniffed || (String(file.mimetype || '').startsWith('application/pdf') ? 'application/pdf' : '');
      if (!mimeType) {
        return res.status(415).json({ error: 'unsupported_content', message: 'Only images and PDFs', filename: safeFilename(fixName(file.originalname)) });
      }
      const exists = subjectType === 'container' ? yard.findContainer(subjectId)
        : subjectType === 'vessel' ? yard.findVessel(subjectId)
        : subjectType === 'warehouse' ? yard.findWarehouse(subjectId) : null;
      if (!exists && (subjectType === 'container' || subjectType === 'vessel' || subjectType === 'warehouse')) {
        return res.status(404).json({ error: 'not_found', message: 'That record does not exist' });
      }
      const id = crypto.randomUUID();
      const ext = mimeType === 'application/pdf' ? '.pdf' : mimeType === 'image/png' ? '.png' : mimeType === 'image/webp' ? '.webp' : '.jpg';
      const storagePath = subjectType + '/' + subjectId + '/' + id + ext;
      const filename = safeFilename(fixName(file.originalname)) || ('file' + ext);
      try {
        await storage.putObject(storagePath, mimeType, file.buffer);
        await pgstore.insertAttachment({
          id, subjectType, subjectId, kind, filename, mimeType, byteSize: file.size,
          storagePath, uploadedBy: actor(req).username, uploadedRole: actor(req).role,
          note, at: new Date().toISOString()
        });
      } catch (e) {
        console.error('attachment failed', e instanceof Error ? e.message : e);
        return res.status(502).json({ error: 'storage_failed', message: 'The file could not be stored' });
      }
      await recordTrail({
        actor: actor(req).username, action: 'file_attached', subject: subjectId,
        detail: { id, kind, filename, bytes: file.size, mimeType, subjectType }
      });
      const files = await pgstore.listAttachments(subjectType, subjectId).catch(() => []);
      return res.status(201).json({ attachment: { id, kind, filename, mimeType, byteSize: file.size, at: new Date().toISOString(), uploadedBy: actor(req).username, note }, files });
    });
  });

  app.get('/api/attachments', auth('manager', 'supervisor', 'clerk', 'accountant'), async (req, res) => {
    const subjectType = V.oneOf(req.query.subjectType, SUBJECTS);
    const subjectId = V.text(req.query.subjectId, { max: 80 });
    if (!subjectType || !subjectId) return bad(res, 'subject_required', 'Say which record to read files for');
    if (!pgstore.enabled) return res.json({ files: [] });
    res.json({ files: await pgstore.listAttachments(subjectType, subjectId).catch(() => []) });
  });

  app.get('/api/files/:id', auth('manager', 'supervisor', 'clerk', 'accountant'), (req, res) => {
    const id = V.text(req.params.id, { max: 60, pattern: /^[0-9a-f-]{36}$/ });
    if (!id || !pgstore.enabled) return res.status(404).json({ error: 'not_found', message: 'File not found' });
    void pgstore.getAttachment(id).then(async (row) => {
      if (!row) return res.status(404).json({ error: 'not_found', message: 'File not found' });
      const object = await storage.getObject(row.storagePath).catch(() => null);
      if (!object) return res.status(404).json({ error: 'not_found', message: 'File not found' });
      res.setHeader('Content-Type', row.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Content-Disposition', 'inline; filename="' + row.filename.replace(/[^\w.\-]/g, '_') + '"');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.send(object.body);
    });
  });

  app.delete('/api/attachments/:id', permit('container.inspect'), write, async (req, res) => {
    const id = V.text(req.params.id, { max: 60, pattern: /^[0-9a-f-]{36}$/ });
    if (!id || !pgstore.enabled) return res.status(404).json({ error: 'not_found', message: 'File not found' });
    const row = await pgstore.getAttachment(id);
    if (!row) return res.status(404).json({ error: 'not_found', message: 'File not found' });
    await storage.removeObject(row.storagePath).catch(() => undefined);
    await pgstore.deleteAttachment(id);
    await recordTrail({ actor: actor(req).username, action: 'file_removed', subject: row.subjectId, detail: { id, filename: row.filename } });
    res.json({ ok: true });
  });

  app.post('/api/containers/:id/move', permit('container.move'), write, async (req, res) => {
    const c = yard.findContainer(String(req.params.id ?? ''));
    if (!c) return res.status(404).json({ error: 'not_found', message: 'Container not found' });
    if (c.status === 'delivered') return res.status(409).json({ error: 'container_gone', message: 'This box has left the yard' });
    const staff = yard.findStaff(String(prop(req.body, 'staffId') ?? ''));
    if (!staff) return bad(res, 'staff_required', 'Pick the person who made the move');
    const block = V.text(prop(req.body, 'block'), { max: 2, pattern: /^[A-Za-z]$/ });
    const row = V.int(prop(req.body, 'row'), { min: 1, max: 99 });
    const tier = V.int(prop(req.body, 'tier'), { min: 1, max: 6 });
    if (!block || row === null || tier === null) return bad(res, 'position_required', 'Enter block, row and tier');
    const note = V.text(prop(req.body, 'note'), { max: 200 });
    c.position = { block: block.toUpperCase(), row, tier };
    if (c.status === 'pending') c.status = 'in_yard';
    if (c.status === 'on_quay') c.status = 'in_yard';
    yard.saveContainer(c);
    const move: Move = {
      id: yard.nextId('MV'),
      containerId: c.id,
      kind: 'yard_move',
      at: new Date().toISOString(),
      staffId: staff.id,
      staffName: staff.name,
      position: staff.position,
      docNo: 'EIR-' + yard.nextId('E').slice(2),
      note: note || 'إلى ' + block.toUpperCase() + '-' + row + '-' + tier,
      signatureName: null
    };
    yard.addMove(move);
    await recordTrail({ actor: actor(req).username, action: 'container_moved', subject: c.number, detail: { staff: staff.name.en, to: block.toUpperCase() + '-' + row + '-' + tier } });
    await yard.flushed();
    res.json({ container: detail(c, yard.snapshot().tariff, now()) });
  });

  app.post('/api/containers/:id/gate-out', permit('container.gate_out'), write, async (req, res) => {
    const c = yard.findContainer(String(req.params.id ?? ''));
    if (!c) return res.status(404).json({ error: 'not_found', message: 'Container not found' });
    if (c.status === 'delivered') return res.status(409).json({ error: 'already_out', message: 'This box already left the yard' });
    const staff = yard.findStaff(String(prop(req.body, 'staffId') ?? ''));
    if (!staff) return bad(res, 'staff_required', 'Pick the person releasing the box');
    const releasedTo = V.text(prop(req.body, 'releasedTo'), { min: 2, max: 120 });
    if (!releasedTo) return bad(res, 'released_to_required', 'Enter who is taking the box');
    const condition = V.oneOf(prop(req.body, 'condition'), ['good', 'damaged'] as const);
    if (!condition) return bad(res, 'condition_required', 'Record the condition at the gate');
    const damageNote = V.text(prop(req.body, 'damageNote'), { max: 200 });
    const signature = V.text(prop(req.body, 'signatureName'), { max: 80 });
    if (condition === 'damaged' && !damageNote) return bad(res, 'damage_note_required', 'Describe the damage');

    c.status = 'delivered';
    c.gateOutAt = new Date().toISOString();
    c.releasedTo = releasedTo;
    c.condition = condition;
    c.damageNote = condition === 'damaged' ? damageNote : null;
    if (!c.invoiceNo) c.invoiceNo = 'INV-' + c.number.slice(-7);
    yard.saveContainer(c);
    const invoice = yard.containerInvoice(c, yard.snapshot().tariff, now());
    yard.addMove({
      id: yard.nextId('MV'),
      containerId: c.id,
      kind: 'gate_out',
      at: c.gateOutAt,
      staffId: staff.id,
      staffName: staff.name,
      position: staff.position,
      docNo: 'EIR-' + c.number.slice(-7),
      note: 'تسليم إلى ' + releasedTo,
      signatureName: signature || releasedTo
    });
    await recordTrail({
      actor: actor(req).username,
      action: 'container_released',
      subject: c.number,
      detail: { releasedTo, staff: staff.name.en, amount: invoice.total, currency: invoice.currency, invoiceNo: invoice.no }
    });
    await yard.flushed();
    res.json({ container: detail(c, yard.snapshot().tariff, now()), invoice });
  });

  app.post('/api/containers/:id/photos', permit('container.inspect'), write, (req, res) => {
    upload.array('files', MAX_PHOTOS)(req, res, async (err: unknown) => {
      if (err) {
        return res.status(400).json({ error: 'upload_failed', message: 'Upload rejected', maxBytes: MAX_PHOTO_BYTES });
      }
      const c = yard.findContainer(String(req.params.id ?? ''));
      if (!c) return res.status(404).json({ error: 'not_found', message: 'Container not found' });
      const files = Array.isArray(req.files) ? req.files : [];
      if (!files.length) return bad(res, 'no_files', 'No photos in the request');
      if (c.photos.length + files.length > MAX_PHOTOS) {
        return res.status(400).json({ error: 'too_many_files', message: 'A box holds at most ' + MAX_PHOTOS + ' photos', maxFiles: MAX_PHOTOS });
      }
      if (!pgstore.enabled) return res.status(503).json({ error: 'storage_unavailable', message: 'No file storage configured' });
      const created: yard.Photo[] = [];
      for (const file of files) {
        const mimeType = sniffType(file.buffer);
        if (!mimeType || !mimeType.startsWith('image/')) {
          return res.status(415).json({ error: 'unsupported_content', message: 'Photos must be JPG, PNG or WebP', filename: safeFilename(fixName(file.originalname)) });
        }
        if (file.size > MAX_FILE_BYTES) {
          return res.status(413).json({ error: 'file_too_large', message: 'The file is larger than 6 MB', maxBytes: MAX_FILE_BYTES });
        }
        const id = crypto.randomUUID();
        const ext = mimeType === 'image/png' ? '.png' : mimeType === 'image/webp' ? '.webp' : '.jpg';
        const storagePath = 'container/' + c.id + '/' + id + ext;
        const filename = safeFilename(fixName(file.originalname)) || ('photo' + ext);
        try {
          await storage.putObject(storagePath, mimeType, file.buffer);
          await pgstore.insertAttachment({
            id, subjectType: 'container', subjectId: c.id, kind: 'photo', filename, mimeType,
            byteSize: file.size, storagePath, uploadedBy: actor(req).username, uploadedRole: actor(req).role,
            note: null, at: new Date().toISOString()
          });
        } catch (e) {
          console.error('photo failed', e instanceof Error ? e.message : e);
          return res.status(502).json({ error: 'storage_failed', message: 'The photo could not be stored' });
        }
        created.push({ id, filename, mimeType, size: file.size, at: new Date().toISOString(), by: actor(req).username });
      }
      c.photos = [...c.photos, ...created];
      yard.saveContainer(c);
      await recordTrail({ actor: actor(req).username, action: 'photos_added', subject: c.number, detail: { count: created.length } });
      await yard.flushed();
      const filesOut = await pgstore.listAttachments('container', c.id).catch(() => []);
      res.json({ container: detail(c, yard.snapshot().tariff, now()), files: filesOut });
    });
  });

  app.get('/api/photos/:id', auth('manager', 'supervisor', 'clerk', 'accountant'), (req, res) => {
    const id = V.text(req.params.id, { max: 60, pattern: /^[0-9a-f-]{36}$/ });
    if (!id) return res.status(404).json({ error: 'not_found', message: 'Photo not found' });
    if (pgstore.enabled) {
      void pgstore.getAttachment(id).then(async (row) => {
        if (!row) return res.status(404).json({ error: 'not_found', message: 'Photo not found' });
        const object = await storage.getObject(row.storagePath).catch(() => null);
        if (!object) return res.status(404).json({ error: 'not_found', message: 'Photo not found' });
        res.setHeader('Content-Type', row.mimeType);
        res.setHeader('Cache-Control', 'private, max-age=86400');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.send(object.body);
      });
      return;
    }
    void yard.loadPhoto(id).then((photo) => {
      if (!photo) return res.status(404).json({ error: 'not_found', message: 'Photo not found' });
      res.setHeader('Content-Type', photo.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.send(Buffer.from(photo.base64, 'base64'));
    });
  });

  app.get('/api/containers/:id/qr.svg', auth('manager', 'supervisor', 'clerk', 'accountant'), (req, res) => {
    const c = yard.findContainer(String(req.params.id ?? ''));
    if (!c) return res.status(404).json({ error: 'not_found', message: 'Container not found' });
    const token = signedToken({ k: 'container', c: c.id }, 180 * 24 * 3600);
    return sendQr(res, publicBase(req) + '/c/' + token);
  });

  app.get('/api/containers/:id/qr-link', auth('manager', 'supervisor', 'clerk', 'accountant'), (req, res) => {
    const c = yard.findContainer(String(req.params.id ?? ''));
    if (!c) return res.status(404).json({ error: 'not_found', message: 'Container not found' });
    const token = signedToken({ k: 'container', c: c.id }, 180 * 24 * 3600);
    res.json({ url: publicBase(req) + '/c/' + token });
  });

  /* ----- vessels ----- */
  app.get('/api/vessels', auth('manager', 'supervisor', 'clerk', 'accountant'), api, (req, res) => {
    const at = now();
    res.json({ vessels: yard.snapshot().vessels.map((v) => vesselOut(v, at)) });
  });

  app.get('/api/vessels/:id', auth('manager', 'supervisor', 'clerk', 'accountant'), api, (req, res) => {
    const v = yard.findVessel(String(req.params.id ?? ''));
    if (!v) return res.status(404).json({ error: 'not_found', message: 'Vessel not found' });
    const t = yard.snapshot().tariff;
    const containers = yard.snapshot().containers.filter((c) => c.vesselId === v.id).map((c) => summarize(c, t, now()));
    res.json({ vessel: vesselOut(v, now()), containers });
  });

  app.post('/api/vessels', permit('vessel.register'), write, async (req, res) => {
    const name = V.text(prop(req.body, 'name'), { min: 2, max: 60 });
    const voyage = V.text(prop(req.body, 'voyage'), { max: 20 });
    const agent = V.text(prop(req.body, 'agent'), { max: 80 });
    const berth = V.text(prop(req.body, 'berth'), { max: 4 });
    const eta = V.text(prop(req.body, 'eta'), { max: 40 });
    if (!name || !voyage || !agent || !eta) return bad(res, 'missing_fields', 'Name, voyage, agent and arrival are required');
    const when = new Date(eta);
    if (Number.isNaN(when.getTime())) return bad(res, 'invalid_eta', 'Arrival must be a date');
    const vessel: Vessel = {
      id: yard.nextId('VS'),
      name: name.toUpperCase(),
      voyage,
      callNo: 'CALL-' + new Date().getFullYear() + '-' + String(Math.floor(Math.random() * 900) + 100),
      agent: { ar: agent, en: agent },
      berth: berth ?? '',
      eta: when.toISOString(),
      ata: null,
      atd: null,
      status: 'expected',
      updatedAt: new Date().toISOString(),
      imo: '', mmsi: '', callSign: '',
      flag: { ar: '', en: '' }, flagCode: '', originCountry: { ar: '', en: '' },
      destCountry: { ar: 'مصر', en: 'Egypt' }, transitCountries: [],
      type: { ar: 'سفينة حاويات', en: 'Container ship' },
      gt: 0, dwt: 0,
      owner: { ar: '', en: '' }, operator: { ar: '', en: '' },
      origin: { ar: '', en: '' }, lastPort: { ar: '', en: '' }, nextPort: { ar: 'الإسكندرية', en: 'Alexandria' },
      draftM: 0, headingDeg: 315, distanceNm: 0, speedKn: 0, simulated: true
    };
    yard.saveVessel(vessel);
    await recordTrail({ actor: actor(req).username, action: 'vessel_registered', subject: vessel.name, detail: { voyage, agent } });
    await yard.flushed();
    res.json({ vessel: vesselOut(vessel, now()) });
  });

  app.post('/api/vessels/:id/status', permit('vessel.register'), write, async (req, res) => {
    const v = yard.findVessel(String(req.params.id ?? ''));
    if (!v) return res.status(404).json({ error: 'not_found', message: 'Vessel not found' });
    const status = V.oneOf(prop(req.body, 'status'), yard.VESSEL_STATUSES);
    if (!status) return bad(res, 'invalid_status', 'Unknown vessel status');
    const at = new Date().toISOString();
    v.status = status;
    if (status === 'alongside' && !v.ata) v.ata = at;
    if (status === 'completed') v.atd = at;
    yard.saveVessel(v);
    await recordTrail({ actor: actor(req).username, action: 'vessel_status', subject: v.name, detail: { status } });
    await yard.flushed();
    res.json({ vessel: vesselOut(v, now()) });
  });

  app.post('/api/vessels/:id/services', permit('vessel.services'), write, async (req, res) => {
    const v = yard.findVessel(String(req.params.id ?? ''));
    if (!v) return res.status(404).json({ error: 'not_found', message: 'Vessel not found' });
    const kind = V.oneOf(prop(req.body, 'kind'), yard.SERVICE_KINDS);
    if (!kind) return bad(res, 'invalid_kind', 'Pick the service');
    const qty = V.num(prop(req.body, 'qty'), { min: 0.5, max: 100 }) ?? 1;
    const unitPrice = V.num(prop(req.body, 'unitPrice'), { min: 0, max: 1_000_000 });
    if (unitPrice === null) return bad(res, 'invalid_price', 'Enter the price of the service');
    const staff = yard.findStaff(String(prop(req.body, 'staffId') ?? ''));
    const service: yard.VesselService = {
      id: yard.nextId('SV'),
      vesselId: v.id,
      kind,
      provider: staff ? staff.name : { ar: yard.SERVICE_LABELS[kind].ar, en: yard.SERVICE_LABELS[kind].en },
      staffId: staff ? staff.id : null,
      qty,
      unitPrice,
      currency: 'USD',
      at: new Date().toISOString(),
      note: V.text(prop(req.body, 'note'), { max: 160 })
    };
    yard.addService(service);
    await recordTrail({ actor: actor(req).username, action: 'vessel_service', subject: v.name, detail: { kind, qty, unitPrice, provider: service.provider.en } });
    await yard.flushed();
    res.json({ vessel: vesselOut(v, now()) });
  });

  /* ----- manifest import ----- */
  app.post('/api/manifest/preview', auth('manager', 'supervisor', 'clerk'), write, (req, res) => {
    const headers = Array.isArray(prop(req.body, 'headers')) ? (prop(req.body, 'headers') as unknown[]).map((h) => String(h)) : [];
    const rows = Array.isArray(prop(req.body, 'rows')) ? (prop(req.body, 'rows') as unknown[]).map((r) => Array.isArray(r) ? r.map((c) => String(c ?? '')) : []) : [];
    if (!headers.length) return bad(res, 'no_headers', 'The file has no header row');
    const known = new Set(yard.snapshot().containers.map((c) => c.number));
    const parsed = parseRows(headers, rows, known);
    res.json({ columns: mapColumns(headers), ...parsed });
  });

  app.post('/api/manifest/commit', auth('manager', 'supervisor', 'clerk'), write, async (req, res) => {
    const headers = Array.isArray(prop(req.body, 'headers')) ? (prop(req.body, 'headers') as unknown[]).map((h) => String(h)) : [];
    const rows = Array.isArray(prop(req.body, 'rows')) ? (prop(req.body, 'rows') as unknown[]).map((r) => Array.isArray(r) ? r.map((c) => String(c ?? '')) : []) : [];
    const vesselId = V.text(prop(req.body, 'vesselId'), { max: 40 });
    const vessel = vesselId ? yard.findVessel(vesselId) : null;
    if (!vessel) return bad(res, 'vessel_required', 'Pick the vessel this manifest belongs to');
    const known = new Set(yard.snapshot().containers.map((c) => c.number));
    const parsed = parseRows(headers, rows, known);
    const good = parsed.rows.filter((r) => r.status === 'ok');
    if (!good.length) return bad(res, 'nothing_to_import', 'No valid rows in this file');
    const at = new Date().toISOString();
    const created: string[] = [];
    for (const row of good) {
      const c: Container = {
        id: yard.nextId('CT'),
        number: row.data.number,
        isoType: row.data.isoType,
        size: row.data.size,
        line: { ar: row.data.line, en: row.data.line },
        blNo: row.data.blNo,
        acid: null,
        customer: { ar: row.data.customer, en: row.data.customer },
        vesselId: vessel.id,
        status: 'on_quay',
        position: null,
        dg: row.data.dg,
        oog: row.data.oog,
        grossKg: row.data.grossKg,
        sealNo: row.data.sealNo,
        condition: 'good',
        damageNote: null,
        dischargedAt: at,
        gateOutAt: null,
        releasedTo: null,
        invoiceNo: null,
        photos: [],
        updatedAt: at
      };
      yard.saveContainer(c);
      yard.addMove({
        id: yard.nextId('MV'),
        containerId: c.id,
        kind: 'discharge',
        at,
        staffId: 'MANIFEST',
        staffName: { ar: 'بيان المركب', en: 'Vessel manifest' },
        position: 'tally_clerk',
        docNo: 'EIR-' + c.number.slice(-7),
        note: 'استيراد بيان ' + vessel.name,
        signatureName: null
      });
      created.push(c.number);
    }
    await recordTrail({ actor: actor(req).username, action: 'manifest_imported', subject: vessel.name, detail: { created: created.length, skipped: parsed.rows.length - good.length } });
    await yard.flushed();
    res.json({ ok: true, created, skipped: parsed.rows.length - good.length, vessel: vesselOut(vessel, now()) });
  });

  /* ----- tariff ----- */
  app.get('/api/tariff', auth('manager', 'supervisor', 'clerk', 'accountant'), (req, res) => {
    res.json({ tariff: yard.snapshot().tariff });
  });

  app.put('/api/tariff', auth('manager'), write, async (req, res) => {
    const current = yard.snapshot().tariff;
    const freeDays = V.int(prop(req.body, 'freeDays'), { min: 0, max: 30 });
    const rate20 = V.num(prop(req.body, 'rate20'), { min: 0, max: 100000 });
    const rate40 = V.num(prop(req.body, 'rate40'), { min: 0, max: 100000 });
    const dgMultiplier = V.num(prop(req.body, 'dgMultiplier'), { min: 1, max: 10 });
    const oogMultiplier = V.num(prop(req.body, 'oogMultiplier'), { min: 1, max: 10 });
    const currency = V.oneOf(prop(req.body, 'currency'), ['USD', 'EGP'] as const);
    if (freeDays === null || rate20 === null || rate40 === null || dgMultiplier === null || oogMultiplier === null || !currency) {
      return bad(res, 'invalid_tariff', 'Check the numbers: free days, both rates and both multipliers');
    }
    const next: Tariff = {
      ...current,
      freeDays,
      rate20,
      rate40,
      dgMultiplier,
      oogMultiplier,
      currency,
      updatedAt: new Date().toISOString(),
      updatedBy: actor(req).username
    };
    yard.saveTariff(next);
    await recordTrail({
      actor: actor(req).username,
      action: 'tariff_changed',
      subject: current.yardId,
      detail: {
        from: { freeDays: current.freeDays, rate20: current.rate20, rate40: current.rate40, dg: current.dgMultiplier, oog: current.oogMultiplier },
        to: { freeDays, rate20, rate40, dg: dgMultiplier, oog: oogMultiplier }
      }
    });
    await yard.flushed();
    res.json({ tariff: next });
  });

  /* ----- people ----- */
  app.get('/api/staff', auth('manager', 'supervisor', 'clerk', 'accountant'), api, (req, res) => {
    const moves = yard.movesToday(now());
    res.json({
      staff: yard.snapshot().staff.map((s) => staffOut(s, moves)),
      positions: yard.POSITIONS.map((p) => ({ key: p.key, ar: p.ar, en: p.en, group: p.group, caps: p.caps })),
      today: { moves: moves.length }
    });
  });

  app.post('/api/staff', auth('manager'), write, async (req, res) => {
    const nameAr = V.text(prop(req.body, 'nameAr'), { min: 2, max: 60 });
    const nameEn = V.text(prop(req.body, 'nameEn'), { min: 2, max: 60 });
    const position = V.text(prop(req.body, 'position'), { max: 40 });
    const shift = V.oneOf(prop(req.body, 'shift'), ['morning', 'evening', 'night'] as const);
    const payBasis = V.oneOf(prop(req.body, 'payBasis'), yard.PAY_BASIS);
    const rate = V.num(prop(req.body, 'rate'), { min: 0, max: 1000000 });
    if (!nameAr || !nameEn || !position || !yard.positionOf(position) || !shift || !payBasis || rate === null) {
      return bad(res, 'invalid_person', 'Name, position, shift, pay basis and rate are required');
    }
    const staff: Staff = {
      id: yard.nextId('ST'),
      name: { ar: nameAr, en: nameEn },
      position,
      shift,
      payBasis,
      rate,
      phone: V.text(prop(req.body, 'phone'), { max: 20 }) ?? '',
      active: true
    };
    yard.saveStaff(staff);
    await recordTrail({ actor: actor(req).username, action: 'staff_added', subject: staff.name.en, detail: { position } });
    await yard.flushed();
    res.json({ staff: staffOut(staff, yard.movesToday(now())) });
  });

  app.patch('/api/staff/:id', auth('manager'), write, async (req, res) => {
    const staff = yard.findStaff(String(req.params.id ?? ''));
    if (!staff) return res.status(404).json({ error: 'not_found', message: 'Person not found' });
    const payBasis = V.oneOf(prop(req.body, 'payBasis'), yard.PAY_BASIS);
    const rate = V.num(prop(req.body, 'rate'), { min: 0, max: 1000000 });
    const shift = V.oneOf(prop(req.body, 'shift'), ['morning', 'evening', 'night'] as const);
    const active = prop(req.body, 'active');
    if (payBasis) staff.payBasis = payBasis;
    if (rate !== null) staff.rate = rate;
    if (shift) staff.shift = shift;
    if (typeof active === 'boolean') staff.active = active;
    yard.saveStaff(staff);
    await recordTrail({ actor: actor(req).username, action: 'staff_updated', subject: staff.name.en, detail: { payBasis: staff.payBasis, rate: staff.rate, active: staff.active } });
    await yard.flushed();
    res.json({ staff: staffOut(staff, yard.movesToday(now())) });
  });

  /* ----- the map: everything the drawing needs, and nothing it does not ----- */
  app.get('/api/map', auth('manager', 'supervisor', 'clerk', 'accountant'), api, (req, res) => {
    const at = now();
    const t = yard.snapshot().tariff;
    const vessels = yard.snapshot().vessels;
    const inbound = vessels
      .filter((v) => v.status === 'expected')
      .map((v) => ({
        id: v.id, name: v.name, voyage: v.voyage, status: v.status,
        headingDeg: v.headingDeg,
        distanceNm: Math.max(0, Math.round(((new Date(v.eta).getTime() - at) / 3600_000) * (v.speedKn || 0) * 10) / 10),
        speedKn: v.speedKn,
        eta: v.eta, origin: v.origin, lastPort: v.lastPort, flag: v.flag,
        flagCode: v.flagCode, originCountry: v.originCountry,
        imo: v.imo, simulated: v.simulated, berth: v.berth || 'B1'
      }));
    const berths = ['B1', 'B2', 'B3'].map((berth) => {
      const v = vessels.find((x) => x.berth === berth && (x.status === 'alongside' || x.status === 'working'));
      return { berth, vessel: v ? { id: v.id, name: v.name, voyage: v.voyage, status: v.status, agent: v.agent } : null };
    });
    const blocks = ['A', 'B', 'C', 'D'].map((block) => {
      const list = yard.snapshot().containers.filter((c) => c.position?.block === block && (c.status === 'in_yard' || c.status === 'pending'));
      return {
        block,
        slots: 24 * 4,
        used: list.length,
        percent: Math.round((list.length / (24 * 4)) * 100),
        containers: list.slice(0, 40).map((c) => ({
          id: c.id,
          number: c.number,
          size: c.size,
          row: c.position?.row ?? 0,
          tier: c.position?.tier ?? 0,
          dg: c.dg,
          damaged: c.condition === 'damaged',
          daysLeft: t.freeDays - yard.storageCharge(c, t, at).days
        }))
      };
    });
    // A truck is on the lane because a move was recorded in the last two hours.
    const since = at - 2 * 3600_000;
    const lanes = yard.snapshot().moves
      .filter((m) => new Date(m.at).getTime() >= since && m.kind !== 'discharge')
      .slice(-6)
      .map((m, i) => {
        const c = yard.findContainer(m.containerId);
        return {
          id: m.id,
          lane: i % 3,
          progress: (i + 1) / 7,
          kind: m.kind,
          at: m.at,
          containerId: m.containerId,
          number: c ? c.number : '',
          staffName: m.staffName
        };
      });
    res.json({
      berths,
      blocks,
      lanes,
      inbound,
      quay: { cranes: vessels.filter((v) => v.status === 'working').length },
      generatedAt: new Date(at).toISOString()
    });
  });

  /* ----- warehouses ----- */
  const warehouseOut = (w: yard.Warehouse) => {
    const usage = yard.warehouseUsage(w);
    const manager = w.managerStaffId ? yard.findStaff(w.managerStaffId) : null;
    return {
      id: w.id,
      name: w.name,
      zone: w.zone,
      areaM2: w.areaM2,
      capacityM3: w.capacityM3,
      manager: manager ? { id: manager.id, name: manager.name, position: manager.position } : null,
      used: usage.used,
      free: usage.free,
      percent: usage.percent,
      items: usage.items
    };
  };

  app.get('/api/warehouses', auth('manager', 'supervisor', 'clerk', 'accountant'), api, (req, res) => {
    const list = yard.snapshot().warehouses.map(warehouseOut);
    const capacity = list.reduce((sum, w) => sum + w.capacityM3, 0);
    const used = list.reduce((sum, w) => sum + w.used, 0);
    res.json({
      warehouses: list,
      totals: { count: list.length, capacity, used, percent: capacity ? Math.round((used / capacity) * 100) : 0 }
    });
  });

  app.get('/api/warehouses/:id', auth('manager', 'supervisor', 'clerk', 'accountant'), api, (req, res) => {
    const w = yard.findWarehouse(String(req.params.id ?? ''));
    if (!w) return res.status(404).json({ error: 'not_found', message: 'Warehouse not found' });
    res.json({
      warehouse: warehouseOut(w),
      contents: w.items.map((item) => ({ ...item })),
      moves: yard.warehouseMovesOf(w.id)
    });
  });

  app.post('/api/warehouses', auth('manager'), write, async (req, res) => {
    const nameAr = V.text(prop(req.body, 'nameAr'), { min: 2, max: 60 });
    const nameEn = V.text(prop(req.body, 'nameEn'), { min: 2, max: 60 });
    const zoneAr = V.text(prop(req.body, 'zoneAr'), { max: 80 });
    const areaM2 = V.num(prop(req.body, 'areaM2'), { min: 10, max: 1_000_000 });
    const capacityM3 = V.num(prop(req.body, 'capacityM3'), { min: 10, max: 10_000_000 });
    const managerStaffId = V.text(prop(req.body, 'managerStaffId'), { max: 20 });
    if (!nameAr || !nameEn || areaM2 === null || capacityM3 === null) {
      return bad(res, 'invalid_warehouse', 'Name, area and capacity are required');
    }
    const warehouse: yard.Warehouse = {
      id: yard.nextId('WH'),
      name: { ar: nameAr, en: nameEn },
      zone: { ar: zoneAr ?? '—', en: zoneAr ?? '—' },
      areaM2,
      capacityM3,
      managerStaffId: managerStaffId ?? null,
      items: []
    };
    yard.saveWarehouse(warehouse);
    await recordTrail({ actor: actor(req).username, action: 'warehouse_added', subject: warehouse.name.en, detail: { areaM2, capacityM3 } });
    await yard.flushed();
    res.json({ warehouse: warehouseOut(warehouse) });
  });

  app.post('/api/warehouses/:id/move', permit('warehouse.move'), write, async (req, res) => {
    const w = yard.findWarehouse(String(req.params.id ?? ''));
    if (!w) return res.status(404).json({ error: 'not_found', message: 'Warehouse not found' });
    const kind = V.oneOf(prop(req.body, 'kind'), ['in', 'out'] as const);
    const docNo = V.text(prop(req.body, 'docNo'), { min: 2, max: 40 });
    const description = V.text(prop(req.body, 'description'), { min: 2, max: 80 });
    const qty = V.num(prop(req.body, 'qty'), { min: 0.1, max: 1_000_000 });
    const volumeM3 = V.num(prop(req.body, 'volumeM3'), { min: 0.1, max: 1_000_000 });
    const customer = V.text(prop(req.body, 'customer'), { max: 80 });
    const staff = yard.findStaff(String(prop(req.body, 'staffId') ?? ''));
    const itemId = V.text(prop(req.body, 'itemId'), { max: 20 });
    if (!kind || !docNo || !description || qty === null || volumeM3 === null) {
      return bad(res, 'invalid_move', 'The document, the goods, the quantity and the volume are required');
    }
    if (!staff) return bad(res, 'staff_required', 'Record who did the movement');

    if (kind === 'in') {
      const usage = yard.warehouseUsage(w);
      if (usage.used + volumeM3 > w.capacityM3) {
        return res.status(409).json({ error: 'warehouse_full', message: 'This warehouse does not have that much room', free: usage.free });
      }
      w.items = [...w.items, {
        id: yard.nextId('WI'),
        description: { ar: description, en: description },
        qty,
        unit: { ar: 'وحدة', en: 'units' },
        volumeM3,
        customer: { ar: customer ?? '—', en: customer ?? '—' },
        inAt: new Date().toISOString()
      }];
    } else {
      const target = itemId ? w.items.find((item) => item.id === itemId) : w.items.find((item) => item.description.ar === description);
      if (!target) return res.status(404).json({ error: 'item_not_found', message: 'No such goods in this warehouse' });
      const share = target.volumeM3 > 0 ? Math.min(1, volumeM3 / target.volumeM3) : 0;
      const remaining = Math.round((target.volumeM3 - volumeM3) * 100) / 100;
      w.items = remaining <= 0
        ? w.items.filter((item) => item.id !== target.id)
        : w.items.map((item) => (item.id === target.id
          ? { ...item, qty: Math.max(0, Math.round((item.qty - item.qty * share) * 100) / 100), volumeM3: remaining }
          : item));
    }
    yard.saveWarehouse(w);
    yard.addWarehouseMove({
      id: yard.nextId('WM'),
      warehouseId: w.id,
      kind,
      docNo,
      description: { ar: description, en: description },
      qty,
      volumeM3,
      customer: { ar: customer ?? '—', en: customer ?? '—' },
      at: new Date().toISOString(),
      staffId: staff.id,
      staffName: staff.name
    });
    await recordTrail({
      actor: actor(req).username,
      action: kind === 'in' ? 'warehouse_in' : 'warehouse_out',
      subject: w.name.en,
      detail: { docNo, description, qty, volumeM3, staff: staff.name.en }
    });
    await yard.flushed();
    res.json({
      warehouse: warehouseOut(w),
      contents: w.items.map((item) => ({ ...item })),
      moves: yard.warehouseMovesOf(w.id)
    });
  });

  /* ----- reports ----- */
  app.get('/api/reports', auth('manager', 'supervisor', 'accountant'), api, (req, res) => {
    const at = now();
    const t = yard.snapshot().tariff;
    const all = yard.snapshot().containers.map((c) => summarize(c, t, at));
    const inYard = all.filter((c) => c.status === 'in_yard' || c.status === 'pending');
    const moves = yard.movesToday(at);
    const staff = yard.snapshot().staff;
    res.json({
      idle: inYard.filter((c) => c.days >= 10).sort((a, b) => b.days - a.days).slice(0, 20),
      overdue: inYard.filter((c) => c.daysLeft < 0).sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 20),
      occupancy: occupancy(t),
      productivity: staff
        .map((s) => {
          const own = moves.filter((m) => m.staffId === s.id);
          return {
            staffId: s.id,
            name: s.name,
            position: s.position,
            payBasis: s.payBasis,
            rate: s.rate,
            moves: own.length,
            pay: s.payBasis === 'move' ? own.length * s.rate : s.rate
          };
        })
        .sort((a, b) => b.moves - a.moves),
      warehouses: yard.snapshot().warehouses.map((w) => {
        const usage = yard.warehouseUsage(w);
        return { id: w.id, name: w.name, zone: w.zone, capacity: w.capacityM3, used: usage.used, free: usage.free, percent: usage.percent };
      }),
      totals: {
        moves: moves.length,
        gateOuts: moves.filter((m) => m.kind === 'gate_out').length,
        accrued: inYard.reduce((sum, c) => sum + c.amount, 0),
        currency: t.currency
      },
      generatedAt: new Date(at).toISOString()
    });
  });

  /* ----- where a box should go: the yard's own suggestion, with its reasons ----- */
  app.get('/api/plan', auth('manager', 'supervisor', 'clerk'), api, (req, res) => {
    const snap = yard.snapshot();
    const BLOCKS = ['A', 'B', 'C', 'D'];
    const ROWS = 24;
    const TIERS = 4;
    const placed = snap.containers.filter((c) => c.position);
    const key = (b: string, r: number, t: number) => b + ':' + r + ':' + t;
    const taken = new Set(placed.map((c) => key(c.position!.block, c.position!.row, c.position!.tier)));

    const occupancy = BLOCKS.map((b) => {
      const inBlock = placed.filter((c) => c.position!.block === b);
      return {
        block: b, used: inBlock.length, capacity: ROWS * TIERS,
        forty: inBlock.filter((c) => c.size === 40).length,
        dg: inBlock.filter((c) => c.dg).length
      };
    });

    // boxes with no place yet, the ones a planner actually has to decide about
    const waiting = snap.containers.filter((c) => !c.position && c.status !== 'delivered');

    const suggestions = waiting.slice(0, 8).map((c) => {
      const reasons: string[] = [];
      // a box that must come out again soon — damaged, or dangerous — sits on the ground
      const groundOnly = c.dg || c.condition === 'damaged';
      // and a dangerous box goes to the block that already has the fewest of them
      const ordered = [...occupancy].sort((a, b) => {
        if (c.dg) return a.dg - b.dg || a.used - b.used;
        return a.used - b.used;
      });
      let chosen: { block: string; row: number; tier: number } | null = null;
      for (const block of ordered) {
        const inBlock = placed.filter((x) => x.position!.block === block.block);
        const rowsWithForty = new Set(inBlock.filter((x) => x.size === c.size).map((x) => x.position!.row));
        // the same size in the same row first: a 40ft box beside 20ft boxes wastes the row
        const rowOrder = [...Array(ROWS).keys()].map((i) => i + 1)
          .sort((r1, r2) => Number(rowsWithForty.has(r2)) - Number(rowsWithForty.has(r1)));
        for (const row of rowOrder) {
          const tiers = groundOnly ? [1] : [1, 2, 3, 4];
          for (const tier of tiers) {
            if (taken.has(key(block.block, row, tier))) continue;
            // never leave a box floating above an empty slot
            if (tier > 1 && !taken.has(key(block.block, row, tier - 1))) continue;
            chosen = { block: block.block, row, tier };
            if (rowsWithForty.has(row)) reasons.push('same_size_row');
            if (tier === 1) reasons.push('ground');
            reasons.push(block.block === (ordered[0]?.block ?? block.block) ? 'least_loaded_block' : 'spreads_load');
            break;
          }
          if (chosen) break;
        }
        if (chosen) break;
      }
      if (!chosen) return null;
      if (groundOnly) reasons.push(c.dg ? 'dangerous_ground' : 'damaged_ground');
      taken.add(key(chosen.block, chosen.row, chosen.tier));
      return {
        containerId: c.id, number: c.number, size: c.size, dg: c.dg, condition: c.condition,
        line: c.line, customer: c.customer, position: chosen, reasons
      };
    }).filter((x) => x !== null);

    res.json({ occupancy, suggestions, waiting: waiting.length });
  });

  /* ----- what needs attention: the yard's own answer to «where do I look today» ----- */
  app.get('/api/alerts', auth('manager', 'supervisor', 'clerk', 'accountant'), api, async (req, res) => {
    const at = now();
    // the clock's own alerts: free days running out, and boxes already costing money
    const out: Array<Record<string, unknown>> = yard.alerts(at).map((a) => ({
      ...a, target: { kind: 'container', id: a.containerId }
    }));

    if (pgstore.enabled) {
      // money the yard has done the work for and not yet asked for
      const repairs = await pgstore.listRepairs(300);
      for (const r of repairs) {
        if (r.status === 'surveyed') {
          out.push({
            id: 'repair_waiting:' + r.id, kind: 'repair_waiting', containerId: r.containerId,
            number: r.containerNumber, daysLeft: 0, amount: r.estimate, currency: r.currency,
            detail: r.damageCode, target: { kind: 'repair', id: r.id }
          });
        } else if (r.status === 'repaired') {
          out.push({
            id: 'repair_unbilled:' + r.id, kind: 'repair_unbilled', containerId: r.containerId,
            number: r.containerNumber, daysLeft: 0, amount: r.chargeAmount, currency: r.currency,
            detail: r.workshop, target: { kind: 'repair', id: r.id }
          });
        }
      }
      // invoices whose date has passed with money still on them
      const invoices = await pgstore.listInvoices(300);
      for (const i of invoices) {
        if (i.balance <= 0.005 || !i.dueAt) continue;
        const late = Math.floor((at - new Date(i.dueAt).getTime()) / 86_400_000);
        if (late < 0) continue;
        out.push({
          id: 'invoice_overdue:' + i.id, kind: 'invoice_overdue', number: i.no,
          daysLeft: -late, amount: i.balance, currency: i.currency,
          detail: i.containerId ?? null, target: { kind: 'invoice', id: i.id }
        });
      }
      // a drawer left open overnight
      const open = await pgstore.currentShift();
      if (open) {
        const hours = Math.floor((at - new Date(open.openedAt).getTime()) / 3_600_000);
        if (hours >= 12) {
          out.push({
            id: 'shift_open:' + open.id, kind: 'shift_open', number: open.cashierName,
            daysLeft: 0, amount: open.float, currency: open.currency, detail: String(hours),
            target: { kind: 'shift', id: open.id }
          });
        }
      }
    }

    res.json({
      alerts: out,
      counts: {
        freeEnding: out.filter((a) => a.kind === 'free_days_ending').length,
        overdue: out.filter((a) => a.kind === 'overdue').length,
        repairWaiting: out.filter((a) => a.kind === 'repair_waiting').length,
        repairUnbilled: out.filter((a) => a.kind === 'repair_unbilled').length,
        invoiceOverdue: out.filter((a) => a.kind === 'invoice_overdue').length,
        shiftOpen: out.filter((a) => a.kind === 'shift_open').length
      }
    });
  });

  /* ----- audit ----- */
  app.get('/api/audit', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit ?? 60) || 60));
    await yard.ensureAuditLoaded();
    // the trail records the account that acted; the screen shows the person
    const entries = audit.list(limit).map((e) => {
      const user = findUser(e.actor);
      return { ...e, actorName: user ? user.name : null };
    });
    res.json({ entries, chain: audit.verify() });
  });

  /* ----- the money: issue an invoice, take a payment, read the balance ----- */

  // Issuing is idempotent: a container has one invoice, and issuing it again
  // returns the same row rather than a second one.
  app.post('/api/containers/:id/invoice', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    const c = yard.findContainer(String(req.params.id));
    if (!c) return res.status(404).json({ error: 'not_found', message: 'Container not found' });
    if (!pgstore.enabled) return res.status(503).json({ error: 'no_store', message: 'The money needs the database' });
    const at = now();
    const invoice = yard.containerInvoice(c, yard.snapshot().tariff, at);
    // A container still inside its free days owes nothing: an invoice for zero
    // is not a record of money, it is a blank page in the ledger.
    if (invoice.total <= 0) return res.status(400).json({ error: 'nothing_due', message: 'Nothing is due on this container yet' });
    const issuedBy = actor(req).name.ar;
    const id = 'inv-' + c.id;
    const due = new Date(at + 7 * 24 * 3600_000).toISOString();
    const saved = await pgstore.issueContainerInvoice({
      id, no: c.invoiceNo || invoice.no, containerId: c.id,
      customerId: null, currency: invoice.currency, total: invoice.total, issuedBy, dueAt: due,
      lines: invoice.lines.map((l) => ({ labelAr: l.label.ar, labelEn: l.label.en, date: l.date, qty: l.qty, rate: l.rate, amount: l.amount }))
    });
    await recordTrail({
      actor: actor(req).username, action: 'invoice_issued', subject: c.number,
      detail: { invoiceNo: saved.no, total: saved.total, currency: saved.currency }
    });
    await yard.flushed();
    res.json({ invoice: saved });
  });

  app.get('/api/invoices', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    if (!pgstore.enabled) return res.json({ invoices: [], totals: { billed: 0, collected: 0, outstanding: 0 } });
    const invoices = await pgstore.listInvoices(200);
    const totals = invoices.reduce((acc, i) => {
      acc.billed = Math.round((acc.billed + i.total) * 100) / 100;
      acc.collected = Math.round((acc.collected + i.paid) * 100) / 100;
      acc.outstanding = Math.round((acc.outstanding + i.balance) * 100) / 100;
      return acc;
    }, { billed: 0, collected: 0, outstanding: 0 });
    res.json({ invoices, totals });
  });

  app.post('/api/invoices/:id/payments', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    if (!pgstore.enabled) return res.status(503).json({ error: 'no_store', message: 'The money needs the database' });
    const amount = V.num(prop(req.body, 'amount'), { min: 0.01, max: 10_000_000 });
    const method = V.oneOf(prop(req.body, 'method'), ['cash', 'bank', 'cheque'] as const);
    const currency = V.oneOf(prop(req.body, 'currency'), ['USD', 'EGP'] as const);
    const receivedBy = String(prop(req.body, 'receivedBy') ?? '');
    const staff = yard.findStaff(receivedBy);
    if (amount === null || !method || !currency) return res.status(400).json({ error: 'bad_request', message: 'amount, method and currency are required' });
    if (!staff) return res.status(400).json({ error: 'bad_staff', message: 'Pick who took the money' });
    try {
      const out = await pgstore.takePayment({
        invoiceId: String(req.params.id), amount, currency, method,
        reference: prop(req.body, 'reference') ? String(prop(req.body, 'reference')).slice(0, 80) : null,
        receivedBy: staff.id,
        note: prop(req.body, 'note') ? String(prop(req.body, 'note')).slice(0, 200) : null
      });
      await recordTrail({
        actor: actor(req).username, action: 'payment_taken', subject: out.invoice.no,
        detail: { receiptNo: out.payment.receiptNo, amount, currency, method, staff: staff.name.en }
      });
      await yard.flushed();
      res.json({ payment: out.payment, invoice: out.invoice });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'OVERPAY') return res.status(400).json({ error: 'overpay', message: 'More than what is left on the invoice' });
      if (code === 'CURRENCY') return res.status(400).json({ error: 'currency', message: 'The payment must be in the invoice currency' });
      if (code === 'NO_INVOICE') return res.status(404).json({ error: 'not_found', message: 'No such invoice' });
      throw e;
    }
  });

  /* ----- the drawer: expenses out, cash in, and what is left ----- */

  app.post('/api/expenses', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    if (!pgstore.enabled) return res.status(503).json({ error: 'no_store', message: 'The money needs the database' });
    const category = V.oneOf(prop(req.body, 'category'), ['labour', 'fuel', 'maintenance', 'utilities', 'equipment_hire', 'other'] as const);
    const currency = V.oneOf(prop(req.body, 'currency'), ['USD', 'EGP'] as const);
    const amount = V.num(prop(req.body, 'amount'), { min: 0.01, max: 10_000_000 });
    const description = String(prop(req.body, 'description') ?? '').trim().slice(0, 120);
    const staff = yard.findStaff(String(prop(req.body, 'paidBy') ?? ''));
    if (!category || !currency || amount === null || description === '') {
      return res.status(400).json({ error: 'missing_fields', message: 'category, description, amount and currency are required' });
    }
    if (!staff) return res.status(400).json({ error: 'bad_staff', message: 'Pick who paid it' });
    try {
      const expense = await pgstore.addExpense({ category, description, amount, currency, paidBy: staff.id });
      await recordTrail({
        actor: actor(req).username, action: 'expense_recorded', subject: expense.category,
        detail: { amount, currency, category, staff: staff.name.en, description }
      });
      await yard.flushed();
      res.json({ expense });
    } catch (e) {
      // a value the database refuses is the request's fault, not the server's
      if ((e as { code?: string }).code === '23514') return res.status(400).json({ error: 'invalid_kind', message: 'That kind of expense is not allowed' });
      throw e;
    }
  });

  app.get('/api/expenses', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    if (!pgstore.enabled) return res.json({ expenses: [], cash: { cashIn: 0, cashOut: 0, net: 0, payments: 0, expenses: 0, currency: 'USD' }, day: null });
    const { from, to } = cairoDay(now());
    const [expenses, cash] = await Promise.all([pgstore.listExpenses(60), pgstore.cashDay(from, to)]);
    res.json({ expenses, cash, day: { from, to } });
  });

  /* ----- the portal: what a customer or a line sees of their own boxes ----- */

  // One read for the whole portal: the customers and the lines the yard serves,
  // with what each of them is holding and what it comes to.
  app.get('/api/portal', auth('manager', 'supervisor', 'clerk', 'accountant'), api, async (req, res) => {
    const snap = yard.snapshot();
    const at = now();
    const parties = new Map<string, { key: string; nameAr: string; nameEn: string; kind: 'customer' | 'line'; containers: number; due: number; inYard: number }>();
    for (const c of snap.containers) {
      for (const kind of ['customer', 'line'] as const) {
        const name = kind === 'customer' ? c.customer : c.line;
        const key = kind + ':' + name.ar;
        const row = parties.get(key) ?? { key, nameAr: name.ar, nameEn: name.en, kind, containers: 0, due: 0, inYard: 0 };
        row.containers += 1;
        if (c.status === 'in_yard' || c.status === 'pending' || c.status === 'on_quay') row.inYard += 1;
        if (c.status !== 'delivered') {
          const inv = yard.containerInvoice(c, snap.tariff, at);
          row.due += inv.total;
        }
        parties.set(key, row);
      }
    }
    const all = [...parties.values()].map((p) => ({ ...p, due: Math.round(p.due * 100) / 100 }))
      .sort((a, b) => b.due - a.due);
    res.json({ currency: snap.tariff.currency, customers: all.filter((p) => p.kind === 'customer'), lines: all.filter((p) => p.kind === 'line') });
  });

  app.get('/api/portal/:kind/:key', auth('manager', 'supervisor', 'clerk', 'accountant'), api, async (req, res) => {
    const kind = String(req.params.kind) === 'line' ? 'line' : 'customer';
    const key = decodeURIComponent(String(req.params.key));
    const snap = yard.snapshot();
    const at = now();
    const boxes = snap.containers.filter((c) => (kind === 'customer' ? c.customer.ar : c.line.ar) === key);
    if (boxes.length === 0) return res.status(404).json({ error: 'not_found', message: 'No such account' });
    const rows = boxes.map((c) => {
      const inv = yard.containerInvoice(c, snap.tariff, at);
      return {
        id: c.id, number: c.number, status: c.status, size: c.size, isoType: c.isoType,
        dischargedAt: c.dischargedAt, days: inv.charge?.days ?? 0, due: inv.total, currency: inv.currency,
        freeDays: inv.charge?.freeDays ?? 0, condition: c.condition, position: c.position
      };
    }).sort((a, b) => b.due - a.due);
    const invoices = pgstore.enabled ? (await pgstore.listInvoices(300)).filter((i) => boxes.some((c) => c.id === i.containerId)) : [];
    const totals = {
      containers: rows.length,
      due: Math.round(rows.reduce((s, r) => s + r.due, 0) * 100) / 100,
      billed: Math.round(invoices.reduce((s, i) => s + i.total, 0) * 100) / 100,
      outstanding: Math.round(invoices.reduce((s, i) => s + i.balance, 0) * 100) / 100,
      currency: rows[0]?.currency ?? 'USD'
    };
    res.json({
      account: { key, kind, nameAr: boxes[0] ? (kind === 'customer' ? boxes[0].customer.ar : boxes[0].line.ar) : key,
                 nameEn: boxes[0] ? (kind === 'customer' ? boxes[0].customer.en : boxes[0].line.en) : key },
      containers: rows, invoices, totals
    });
  });

  /* ----- repairs: survey a damaged box, approve a charge, finish the work ----- */

  app.get('/api/repairs', auth('manager', 'supervisor', 'clerk', 'accountant'), api, async (req, res) => {
    if (!pgstore.enabled) return res.json({ repairs: [] });
    res.json({ repairs: await pgstore.listRepairs(120) });
  });

  app.get('/api/containers/:id/repairs', auth('manager', 'supervisor', 'clerk', 'accountant'), api, async (req, res) => {
    if (!pgstore.enabled) return res.json({ repairs: [] });
    const all = await pgstore.listRepairs(300);
    res.json({ repairs: all.filter((r) => r.containerId === String(req.params.id)) });
  });

  app.post('/api/containers/:id/repairs', auth('manager', 'supervisor', 'clerk'), api, async (req, res) => {
    if (!pgstore.enabled) return res.status(503).json({ error: 'no_store', message: 'Repairs need the database' });
    const c = yard.findContainer(String(req.params.id));
    if (!c) return res.status(404).json({ error: 'not_found', message: 'Container not found' });
    const damageCode = String(prop(req.body, 'damageCode') ?? '').trim().slice(0, 24).toUpperCase();
    const estimate = V.num(prop(req.body, 'estimate'), { min: 0, max: 10_000_000 });
    const currency = V.oneOf(prop(req.body, 'currency'), ['USD', 'EGP'] as const);
    const staff = yard.findStaff(String(prop(req.body, 'surveyedBy') ?? ''));
    const note = prop(req.body, 'note') ? String(prop(req.body, 'note')).slice(0, 160) : null;
    if (!damageCode) return res.status(400).json({ error: 'missing_fields', message: 'A damage code is required' });
    if (estimate === null || !currency) return res.status(400).json({ error: 'missing_fields', message: 'estimate and currency are required' });
    if (!staff) return res.status(400).json({ error: 'bad_staff', message: 'Pick who surveyed it' });
    const repair = await pgstore.surveyRepair({ containerId: c.id, damageCode, surveyedBy: staff.id, estimate, currency, note });
    await recordTrail({
      actor: actor(req).username, action: 'repair_surveyed', subject: c.number,
      detail: { amount: estimate, currency, staff: staff.name.en, description: damageCode }
    });
    await yard.flushed();
    res.json({ repair });
  });

  app.post('/api/repairs/:id/approve', auth('manager', 'supervisor'), api, async (req, res) => {
    if (!pgstore.enabled) return res.status(503).json({ error: 'no_store', message: 'Repairs need the database' });
    const chargeAmount = V.num(prop(req.body, 'chargeAmount'), { min: 0, max: 10_000_000 });
    const staff = yard.findStaff(String(prop(req.body, 'approvedBy') ?? ''));
    if (chargeAmount === null) return res.status(400).json({ error: 'missing_fields', message: 'chargeAmount is required' });
    if (!staff) return res.status(400).json({ error: 'bad_staff', message: 'Pick who approved it' });
    try {
      const repair = await pgstore.approveRepair({ id: String(req.params.id), approvedBy: staff.id, chargeAmount });
      await recordTrail({
        actor: actor(req).username, action: 'repair_approved', subject: repair.containerNumber,
        detail: { amount: chargeAmount, currency: repair.currency, staff: staff.name.en, description: repair.damageCode }
      });
      await yard.flushed();
      res.json({ repair });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'NO_REPAIR') return res.status(404).json({ error: 'not_found', message: 'No such repair' });
      if (code === 'REPAIR_STATE') return res.status(409).json({ error: 'repair_state', message: 'Only a survey can be approved' });
      throw e;
    }
  });

  app.post('/api/repairs/:id/done', auth('manager', 'supervisor'), api, async (req, res) => {
    if (!pgstore.enabled) return res.status(503).json({ error: 'no_store', message: 'Repairs need the database' });
    const workshop = String(prop(req.body, 'workshop') ?? '').trim().slice(0, 80);
    const repairCost = V.num(prop(req.body, 'repairCost'), { min: 0, max: 10_000_000 });
    if (!workshop) return res.status(400).json({ error: 'missing_fields', message: 'Name the workshop' });
    if (repairCost === null) return res.status(400).json({ error: 'missing_fields', message: 'repairCost is required' });
    try {
      const repair = await pgstore.completeRepair({ id: String(req.params.id), workshop, repairCost });
      await recordTrail({
        actor: actor(req).username, action: 'repair_done', subject: repair.containerNumber,
        detail: { amount: repairCost, currency: repair.currency, description: workshop }
      });
      await yard.flushed();
      res.json({ repair });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'NO_REPAIR') return res.status(404).json({ error: 'not_found', message: 'No such repair' });
      if (code === 'REPAIR_STATE') return res.status(409).json({ error: 'repair_state', message: 'Only an approved repair can be finished' });
      if (code === 'REPAIR_OVER_COST') return res.status(400).json({ error: 'repair_over_cost', message: 'The cost is above what was approved' });
      throw e;
    }
  });

  app.post('/api/repairs/:id/bill', auth('manager', 'accountant'), api, async (req, res) => {
    if (!pgstore.enabled) return res.status(503).json({ error: 'no_store', message: 'Repairs need the database' });
    try {
      const out = await pgstore.billRepair({ id: String(req.params.id) });
      await recordTrail({
        actor: actor(req).username, action: 'repair_billed', subject: out.repair.containerNumber,
        detail: { amount: out.repair.chargeAmount, currency: out.repair.currency, description: out.invoiceNo }
      });
      await yard.flushed();
      res.json(out);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'NO_REPAIR') return res.status(404).json({ error: 'not_found', message: 'No such repair' });
      if (code === 'REPAIR_STATE') return res.status(409).json({ error: 'repair_state', message: 'Only a finished repair can be billed' });
      if (code === 'NO_INVOICE') return res.status(409).json({ error: 'no_invoice', message: 'The container has no invoice yet' });
      throw e;
    }
  });

  /* ----- the shift: open with a float, close against the count ----- */

  app.get('/api/shift', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    pgstore.setShiftCurrency(yard.snapshot().tariff.currency);
    if (!pgstore.enabled) return res.json({ shift: null, lastClosed: null, movements: { payments: [], expenses: [] } });
    const [shift, lastClosed] = await Promise.all([pgstore.currentShift(), pgstore.lastClosedShift()]);
    const record = shift ?? lastClosed;
    const movements = record
      ? await pgstore.movementsSince(record.openedAt, record.closedAt)
      : { payments: [], expenses: [] };
    res.json({ shift, lastClosed, movements });
  });

  app.post('/api/shift/open', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    pgstore.setShiftCurrency(yard.snapshot().tariff.currency);
    if (!pgstore.enabled) return res.status(503).json({ error: 'no_store', message: 'The money needs the database' });
    const staff = yard.findStaff(String(prop(req.body, 'cashier') ?? ''));
    const float = V.num(prop(req.body, 'float'), { min: 0, max: 10_000_000 });
    const currency = V.oneOf(prop(req.body, 'currency'), ['USD', 'EGP'] as const);
    if (!staff) return res.status(400).json({ error: 'bad_staff', message: 'Pick the cashier' });
    if (float === null || !currency) return res.status(400).json({ error: 'missing_fields', message: 'float and currency are required' });
    try {
      // the drawer is the yard's money: the currency on the request only has to
      // match it, it never overrides what the yard prices in
      if (currency !== yard.snapshot().tariff.currency) {
        return bad(res, 'currency_mismatch', 'The drawer is counted in the yard currency');
      }
      const shift = await pgstore.openShift({ cashier: staff.id, float, currency });
      await recordTrail({
        actor: actor(req).username, action: 'shift_opened', subject: shift.id,
        detail: { staff: staff.name.en, amount: float, currency }
      });
      await yard.flushed();
      res.json({ shift });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'SHIFT_OPEN') return res.status(409).json({ error: 'shift_open', message: 'A shift is already open' });
      throw e;
    }
  });

  app.post('/api/shift/close', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    pgstore.setShiftCurrency(yard.snapshot().tariff.currency);
    if (!pgstore.enabled) return res.status(503).json({ error: 'no_store', message: 'The money needs the database' });
    const id = String(prop(req.body, 'id') ?? '');
    const counted = V.num(prop(req.body, 'counted'), { min: 0, max: 10_000_000 });
    const staff = yard.findStaff(String(prop(req.body, 'closedBy') ?? ''));
    const note = prop(req.body, 'note') ? String(prop(req.body, 'note')).slice(0, 160) : null;
    if (!staff) return res.status(400).json({ error: 'bad_staff', message: 'Pick who closed the shift' });
    if (counted === null) return res.status(400).json({ error: 'missing_fields', message: 'counted is required' });
    try {
      const shift = await pgstore.closeShift({ id, counted, closedBy: staff.id, closedByName: staff.name.ar, note });
      await recordTrail({
        actor: actor(req).username, action: 'shift_closed', subject: shift.id,
        detail: {
          staff: staff.name.en, amount: counted, currency: shift.currency,
          expected: shift.expected, difference: shift.difference
        }
      });
      await yard.flushed();
      res.json({ shift });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'SHIFT_CLOSED') return res.status(409).json({ error: 'shift_closed', message: 'This shift is already closed' });
      if (code === 'NO_SHIFT') return res.status(404).json({ error: 'not_found', message: 'No such shift' });
      throw e;
    }
  });

  app.get('/api/invoices/:id/payments', auth('manager', 'supervisor', 'accountant'), api, async (req, res) => {
    if (!pgstore.enabled) return res.json({ payments: [] });
    res.json({ payments: await pgstore.listPayments(String(req.params.id)) });
  });

  /* ----- notifications: what happened, each with the record it is about ----- */
  app.get('/api/notifications', auth('manager', 'supervisor', 'clerk', 'accountant'), api, async (req, res) => {
    const at = now();
    const s2 = yard.snapshot();
    const tariff = s2.tariff;
    const items: Array<Record<string, unknown>> = [];

    // a box in or out, from the moves of the last day
    const recent = s2.moves.filter((m) => new Date(m.at).getTime() > at - 24 * 3600_000).slice(-14).reverse();
    for (const m of recent) {
      const c = yard.findContainer(m.containerId);
      if (!c) continue;
      const out = m.kind === 'gate_out';
      items.push({
        id: 'mv-' + m.id, kind: out ? 'container_out' : 'container_in', at: m.at,
        title: out ? { ar: 'خرجت من البوابة', en: 'Left the gate' } : { ar: 'دخلت الساحة', en: 'Entered the yard' },
        lead: c.number,
        body: (m.staffName?.ar ?? '') + ' · ' + (m.kind === 'gate_out' ? 'البوابة' : 'الساحة'),
        href: '/containers/' + c.id
      });
    }

    // free days crossing: one day left, or already costing money
    for (const c of s2.containers) {
      if (c.status === 'delivered') continue;
      const charge = yard.storageCharge(c, tariff, at);
      const left = tariff.freeDays - charge.days;
      if (left === 1 || left === 0 || left === -1) {
        items.push({
          id: 'st-' + c.id + '-' + left, kind: 'storage', at: new Date(at).toISOString(),
          title: left > 0 ? { ar: 'فاضل يوم مجاني', en: 'One free day left' }
            : left === 0 ? { ar: 'آخر يوم مجاني', en: 'Last free day' }
            : { ar: 'عليها فلوس تخزين', en: 'Storage charged' },
          lead: c.number,
          body: left < 0 ? 'عدّى المجاني بـ ' + Math.abs(left) + ' يوم' : '',
          href: '/containers/' + c.id
        });
      }
    }

    // a ship on its way in
    for (const v of s2.vessels.map((x) => vesselOut(x, at)).filter((x) => x.status === 'expected')) {
      const hours = Math.max(0, Math.round((new Date(v.eta).getTime() - at) / 3600_000));
      items.push({
        id: 'vs-' + v.id, kind: 'vessel', at: new Date(at).toISOString(),
        title: { ar: 'مركب متوقعة', en: 'Vessel expected' },
        lead: v.name,
        body: (v.flag?.ar ? 'علم ' + v.flag.ar + ' · ' : '') + (hours >= 48
          ? 'توصل بعد ' + Math.round(hours / 24) + ' يوم'
          : 'توصل بعد ' + hours + ' ساعة'),
        href: '/vessels/' + v.id
      });
    }

    // a document that was just uploaded
    if (pgstore.enabled) {
      const files = await pgstore.recentAttachments(6).catch(() => []);
      for (const f of files) {
        items.push({
          id: 'fl-' + f.id, kind: 'document', at: f.at,
          title: { ar: 'مستند جديد', en: 'New document' },
          lead: f.filename,
          body: f.uploadedBy ? 'رفعه ' + f.uploadedBy : '',
          href: f.subjectType === 'container' ? '/containers/' + f.subjectId
            : f.subjectType === 'vessel' ? '/vessels/' + f.subjectId
            : f.subjectType === 'warehouse' ? '/warehouses/' + f.subjectId : '/api/files/' + f.id
        });
      }
    }

    items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    // keep the feed mixed: the newest of every kind, then the rest by time
    const byKind = new Map<string, Array<Record<string, unknown>>>();
    for (const it of items) {
      const k = String(it.kind);
      if (!byKind.has(k)) byKind.set(k, []);
      byKind.get(k)!.push(it);
    }
    const head: Array<Record<string, unknown>> = [];
    for (const list of byKind.values()) head.push(...list.slice(0, 4));
    const headIds = new Set(head.map((x) => String(x.id)));
    const rest = items.filter((x) => !headIds.has(String(x.id)));
    const mixed = [...head, ...rest].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 18);
    res.json({ notifications: mixed, generatedAt: new Date(at).toISOString() });
  });

  /* ----- demo reset ----- */
  app.post('/api/demo/reset', auth('manager'), write, async (req, res) => {
    yard.reset();
    await recordTrail({ actor: actor(req).username, action: 'demo_reset', subject: 'yard', detail: null });
    await yard.flushed();
    res.json({ ok: true });
  });

  /* ----- public container card, the page a QR opens ----- */
  app.get('/api/public/container/:token', (req, res) => {
    const token = readSignedToken(String(req.params.token ?? ''));
    if (!token || token.k !== 'container' || typeof token.c !== 'string') {
      return res.status(404).json({ error: 'not_found', message: 'This link is not valid' });
    }
    const c = yard.findContainer(token.c);
    if (!c) return res.status(404).json({ error: 'not_found', message: 'Container not found' });
    const t = yard.snapshot().tariff;
    const charge = yard.storageCharge(c, t, now());
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      card: {
        number: c.number,
        size: c.size,
        isoType: c.isoType,
        line: c.line,
        customer: c.customer,
        status: c.status,
        position: c.position,
        dg: c.dg,
        oog: c.oog,
        condition: c.condition,
        dischargedAt: c.dischargedAt,
        gateOutAt: c.gateOutAt,
        vessel: vesselRef(c.vesselId),
        days: charge.days,
        freeDays: charge.freeDays,
        daysLeft: charge.freeDays - charge.days,
        amount: charge.amount,
        currency: charge.currency
      }
    });
  });
}

function publicBase(req: Request): string {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000');
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0];
  return proto + '://' + host;
}

// The QR carries the container card's public link, so a scan opens the box's
// state without a login.
function sendQr(res: Response, text: string): Response {
  void QRCode.toString(text, { type: 'svg', margin: 1, width: 240 })
    .then((svg) => {
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(svg);
    })
    .catch(() => res.status(500).json({ error: 'qr_failed', message: 'Could not draw the code' }));
  return res;
}

export type { Charge, Invoice, Role };
