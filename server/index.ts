import express, { type Request, type RequestHandler, type Response, type NextFunction } from 'express';
import type { Booking, Checkin, Localized, Role, Status, Attachment } from './domain.ts';
import multer from 'multer';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import * as store from './store.ts';
import { DEMO_CARRIER, demoDriverId } from './fixtures.ts';
import * as audit from './audit.ts';
import { evaluate, REASONS, suggestReason, waiting, WAITING_GRACE_MIN, WEIGHT_TOLERANCE } from './checks.ts';
import { standing, receiveDoc, releaseFile, buildCustomsFile, fileSummary as customsSummary, DOC_KEYS, STEP_KEYS } from './customs.ts';
import { mapColumns, validateRows } from './import.ts';
import * as slots from './slots.ts';
import { analytics as analyticsPayload } from './analytics.ts';
import * as escalations from './escalations.ts';
import {
  hashPassword, verifyPassword, signToken, verifyToken, sniffType, safeFilename,
  ALLOWED_UPLOADS, limiter, securityHeaders, sameOriginWrites, latinDigits, V, bad
} from './security.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Server renderer for the first paint, built by vite.ssr.config.ts. If the
// build is missing the app falls back to the client-only shell.
type BootData = { lang: 'ar' | 'en'; route: 'login'; user: null; pending: 0 };
let renderShell: ((boot: BootData) => string) | undefined;
try {
  const mod: unknown = await import('../dist-ssr/entry-server.js');
  if (mod && typeof mod === 'object' && 'render' in mod && typeof mod.render === 'function') {
    const render = mod.render;
    renderShell = (boot) => { const html: unknown = render(boot); return typeof html === 'string' ? html : ''; };
  }
} catch { /* client renders routes when the server bundle is unavailable */ }

import * as notify from './notify.ts';

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 1);

/* ---------------- signing secret (persisted, never shipped to the client) ---------------- */
const WRITABLE_ROOT = process.env.VERCEL ? '/tmp' : path.join(__dirname, '..');
const DATA_DIR = path.join(WRITABLE_ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
function loadSecret() {
  if (process.env.PG_TOKEN_SECRET) return process.env.PG_TOKEN_SECRET;
  const file = path.join(DATA_DIR, 'token-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(32).toString('base64url');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}
const TOKEN_SECRET = loadSecret();
const TOKEN_TTL_SECONDS = 14 * 24 * 3600;

/* ---------------- users: scrypt hashes, demo passwords from env ---------------- */
const NOTIFY_KINDS = ['exception_raised', 'exception_decided', 'permit_issued', 'customs_released', 'grace_passed', 'window_missed'];

type SeedUser = {username: string; role: Role; name: Localized; phone: string; company?: Localized};
type User = Omit<SeedUser, 'company'> & {lang: 'ar' | 'en'; avatar: string | null; company: Localized | null; shift: string | null; gate: string | null; graceMinutes: number | null; hourlyRate: number | null; notify: Record<string, boolean>; passwordHash: string};
const USER_SEEDS: SeedUser[] = [
  { username: 'guard@portgate.demo', role: 'guard', name: { ar: 'أمن البوابة', en: 'Gate guard' }, phone: '01000000000' },
  { username: 'supervisor@portgate.demo', role: 'supervisor', name: { ar: 'مشرف الوردية', en: 'Shift supervisor' }, phone: '01000000000' },
  { username: 'manager@portgate.demo', role: 'manager', name: { ar: 'مدير التشغيل', en: 'Operations manager' }, phone: '01000000000' },
  { username: 'carrier@portgate.demo', role: 'carrier', name: { ar: 'مكتب الناقل التجريبي', en: 'Demo carrier desk' }, phone: '01000000000', company: DEMO_CARRIER }
];
const USERS: User[] = USER_SEEDS.map((u) => ({
  ...u,
  lang: 'ar',
  avatar: null,
  company: u.company || null,
  shift: u.role === 'guard' ? 'morning' : null,
  gate: u.role === 'guard' ? 'G1' : null,
  graceMinutes: u.role === 'manager' ? 30 : null,
  hourlyRate: u.role === 'manager' ? 850 : null,
  notify: Object.fromEntries(NOTIFY_KINDS.map((k) => [k, true])),
  passwordHash: hashPassword(process.env['PG_' + u.role.toUpperCase() + '_PASSWORD'] || 'gate2026')
}));

const findUser = (email: unknown) => USERS.find((u) => u.username === String(email || '').trim().toLowerCase());
const publicProfile = (u: User) => ({
  username: u.username,
  email: u.username,
  role: u.role,
  name: u.name,
  phone: u.phone || '',
  lang: u.lang,
  avatar: u.avatar ? '/api/profile/avatar/' + u.username : null,
  shift: u.shift,
  gate: u.gate,
  company: u.company,
  graceMinutes: u.graceMinutes,
  hourlyRate: u.hourlyRate,
  notify: u.notify
});

const LOGIN_DUMMY_HASH = hashPassword(crypto.randomBytes(24).toString('hex'));
const API_KEY = process.env.PG_API_KEY || 'pg_demo_key_2026';
const API_CLIENTS: Record<string, string> = { [API_KEY]: 'demo-office' };

/* ---------------- sessions ---------------- */
const SESSION_TTL_SECONDS = 8 * 3600;

/* Sessions are stateless: the cookie carries an HMAC-signed payload, so a
   cold start, a second instance or a serverless invocation all read the same
   session without a shared store. Signing and expiry are checked on every
   request by verifyToken. */
function createSession(user: User) {
  return signToken(
    { u: user.username, r: user.role, n: user.name, k: 'session' },
    TOKEN_SECRET,
    SESSION_TTL_SECONDS
  );
}

function sessionCookie(req: Request, id: string, maxAgeSeconds: number) {
  const https = req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0] === 'https';
  return [
    'pg_session=' + id,
    'HttpOnly',
    'Path=/',
    'SameSite=Strict',
    'Max-Age=' + maxAgeSeconds,
    https ? 'Secure' : null
  ].filter(Boolean).join('; ');
}

function parseCookies(header = '') {
  const out: Record<string, string> = Object.create(null);
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function currentSession(req: Request) {
  const token = parseCookies(req.headers.cookie || '').pg_session;
  if (!token) return null;
  const body = verifyToken(token, TOKEN_SECRET);
  if (!body || body.k !== 'session' || typeof body.u !== 'string') return null;
  const user = findUser(body.u);
  if (!user) return null;
  return { username: user.username, role: user.role, name: user.name };
}

/* Every endpoint below names the roles allowed to call it. The UI only hides
   buttons; this is the check that actually enforces the role. */
type Session = NonNullable<ReturnType<typeof currentSession>>;
const authenticated = new WeakMap<Request, Session>();
function actor(req: Request): Session {
  const result = authenticated.get(req);
  if (!result) throw new Error('Authenticated handler missing session');
  return result;
}
function auth(...roles: Role[]): RequestHandler {
  return (req, res, next) => {
    const session = currentSession(req);
    if (!session) return res.status(401).json({ error: 'unauthorized', message: 'Sign in first' });
    if (roles.length && !roles.includes(session.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Role ' + session.role + ' cannot do this' });
    }
    authenticated.set(req, session);
    next();
  };
}
const ALL_ROLES: Role[] = ['guard', 'supervisor', 'manager'];
// A carrier is not a staff role: it may only see its own bookings and the slot
// grid, never the gate board, the registry or another company's trips.
const ANY_ROLE: Role[] = [...ALL_ROLES, 'carrier'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/* ---------------- trip tokens for public links ---------------- */
const tokenCache = new Map<string, { token: string; expiresAt: number }>();
function tripToken(ref: string) {
  const now = Date.now();
  const hit = tokenCache.get(ref);
  if (hit && hit.expiresAt - now > 24 * 3600 * 1000) return hit.token;
  const token = signToken({ r: ref, k: 'trip' }, TOKEN_SECRET, TOKEN_TTL_SECONDS);
  tokenCache.set(ref, { token, expiresAt: now + TOKEN_TTL_SECONDS * 1000 });
  return token;
}
function queueToken(company: string) {
  return signToken({ c: company, k: 'queue' }, TOKEN_SECRET, 7 * 24 * 3600);
}
function companyFromQueueToken(token: unknown) {
  const body = verifyToken(token, TOKEN_SECRET);
  if (!body || body.k !== 'queue' || typeof body.c !== 'string') return null;
  return body.c;
}
function bookingFromToken(token: unknown, purpose = 'trip') {
  const body = verifyToken(token, TOKEN_SECRET);
  if (!body || body.k !== purpose || typeof body.r !== 'string') return null;
  return store.findBooking(body.r);
}
function publicBase(req: Request) {
  return process.env.PG_PUBLIC_URL || (req.protocol + '://' + req.get('host'));
}

/* ---------------- uploads ---------------- */
const UPLOAD_DIR = path.join(WRITABLE_ROOT, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 5;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES, fields: 4, fieldSize: 1024 }
});

/* ---------------- serializers ---------------- */
const publicCheckin = (c: Checkin | null) => c ? { ...c } : null;
type Timeline = { at: string; key: string; reason?: string; permitNo?: string; by?: string | null; note?: string | null };

const publicTrip = (b: Booking) => {
  const ci = store.checkinFor(b.id);
  const timeline: Timeline[] = [{ at: b.createdAt, key: 'booked' }];
  if (ci) {
    timeline.push({ at: ci.at, key: 'arrived' });
    if (ci.reason) timeline.push({ at: ci.at, key: 'exception', reason: ci.reason });
    if (ci.decidedAt && ci.decision === 'approved') timeline.push({ at: ci.decidedAt, key: 'approved' });
    if (ci.decidedAt && ci.decision === 'rejected') timeline.push({ at: ci.decidedAt, key: 'rejected' });
    if (ci.permitAt && ci.permitNo) timeline.push({ at: ci.permitAt, key: 'permitted', permitNo: ci.permitNo });
  }
  timeline.sort((x, y) => (Date.parse(x.at ?? '') - Date.parse(y.at ?? '')));
  return {
    ref: b.ref,
    plate: b.plate,
    container: b.container,
    company: b.company,
    cargo: b.cargo,
    driver: b.driver,
    gate: b.gate,
    dock: b.dock,
    status: b.status,
    appointmentWindow: b.appointmentWindow,
    expectedArrival: b.expectedArrival,
    cargoReleased: b.cargoReleased,
    permitNo: ci?.permitNo || null,
    reason: ci?.reason || null,
    waiting: waiting(b, ci),
    timeline
  };
};

const tripTimeline = (b: Booking) => {
  const ci = store.checkinFor(b.id);
  const rows: Timeline[] = [{ at: b.createdAt, key: 'booked' }];
  if (ci) {
    rows.push({ at: ci.at, key: 'arrived' });
    if (ci.reason) rows.push({ at: ci.at, key: 'exception', reason: ci.reason });
    if (ci.decidedAt && ci.decision === 'approved') rows.push({ at: ci.decidedAt, key: 'approved', by: ci.decidedBy, note: ci.decisionNote });
    if (ci.decidedAt && ci.decision === 'rejected') rows.push({ at: ci.decidedAt, key: 'rejected', by: ci.decidedBy, note: ci.decisionNote });
    if (ci.permitAt && ci.permitNo) rows.push({ at: ci.permitAt, key: 'permitted', permitNo: ci.permitNo });
  }
  return rows.sort((x, y) => (Date.parse(x.at ?? '') - Date.parse(y.at ?? '')));
};

const serializeBooking = (input: Booking | null) => {
  if (!input) throw new Error('Booking went missing');
  const b = input;
  const { searchKey, ...rest } = b;
  const ci = store.checkinFor(b.id);
  return {
    ...rest,
    customs: customsSummary(b.customsFile),
    timeline: tripTimeline(b),
    checkin: ci ? publicCheckin(ci) : null,
    attachments: store.attachmentsFor(b.id),
    waiting: waiting(b, ci),
    passUrl: '/pass/' + tripToken(b.ref),
    statusUrl: '/status/' + tripToken(b.ref),
    ...(ci?.permitAt ? { statementUrl: '/statement/' + signToken({ r: b.ref, k: 'statement' }, TOKEN_SECRET, 7 * 24 * 3600) } : {})
  };
};

// The trail is part of what a request promises, so its writes are awaited. A
// store error is logged and reported to the caller instead of becoming an
// unhandled rejection that takes the request down with it.
const recordTrail = (input: Parameters<typeof audit.append>[0]) =>
  audit.append(input).catch((e: unknown) => {
    console.error('audit: append failed', e instanceof Error ? e.message : e);
    return null;
  });

/* ---------------- middleware ---------------- */
app.use(securityHeaders({ https: IS_PROD || process.env.PG_HTTPS === '1' }));

// The shared store (when PG_KV_URL and PG_KV_TOKEN are set) is read once per
// process, before the first request is answered, so no request ever sees the
// seed while a saved state exists.
let hydrating: Promise<void> | null = null;
app.use((_req, _res, next) => {
  if (!hydrating) hydrating = store.hydrate();
  hydrating
    .then(() => store.refreshIfStale())
    .then(() => next(), () => next());
});
app.use(compression());
app.use((req, res, next) => {
  res.setHeader('X-Request-Id', crypto.randomBytes(8).toString('hex'));
  next();
});
app.use(express.json({ limit: '100kb' }));
app.use(sameOriginWrites);
app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use('/api', limiter({ windowMs: 60_000, max: 600, name: 'api' }));

/* ---------------- auth ---------------- */
const loginLimit = limiter({
  windowMs: 5 * 60_000,
  max: 5,
  name: 'login',
  by: (req) => req.ip + ':' + String(prop(req.body, 'email') || prop(req.body, 'username') || '').toLowerCase()
});

app.post('/api/auth/login', loginLimit, (req, res) => {
  const email = V.text(prop(req.body, 'email') ?? prop(req.body, 'username'), { max: 120 });
  const password = V.text(prop(req.body, 'password'), { max: 200, min: 1 });
  if (email === null) return bad(res, 'invalid_email', 'Enter a valid email address');
  if (!password) return bad(res, 'invalid_password', 'Enter your password');
  const normalized = String(email).trim().toLowerCase();
  if (!EMAIL_RE.test(normalized)) return bad(res, 'invalid_email', 'Enter a valid email address');
  const user = findUser(normalized);
  const ok = user ? verifyPassword(password, user.passwordHash) : verifyPassword(password, LOGIN_DUMMY_HASH) && false;
  if (!user || !ok) {
    void recordTrail({ actor: normalized, action: 'login_failed', subject: normalized, detail: { ip: req.ip } });
    return res.status(401).json({ error: 'invalid_credentials', message: 'Wrong email or password' });
  }
  const id = createSession(user);
  res.setHeader('Set-Cookie', sessionCookie(req, id, SESSION_TTL_SECONDS));
  res.setHeader('Cache-Control', 'no-store');
  void recordTrail({ actor: user.username, action: 'login_ok', subject: user.username, detail: { ip: req.ip, role: user.role } });
  res.json({ user: { username: user.username, email: user.username, role: user.role, name: user.name }, sessionTtlMinutes: SESSION_TTL_SECONDS / 60 });
});

app.post('/api/auth/logout', (req, res) => {
  const token = parseCookies(req.headers.cookie || '').pg_session;
  if (token) /* removed */ void (token);
  res.setHeader('Set-Cookie', 'pg_session=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const s = currentSession(req);
  res.setHeader('Cache-Control', 'no-store');
  const u = s ? findUser(s.username) : null;
  res.json({ user: u ? publicProfile(u) : null });
});

/* ---------------- bookings: server-side search, filter, pagination ---------------- */
const STATUSES = ['expected', 'checked_in', 'permitted', 'exception', 'rejected'];
const GATES = ['G1', 'G2', 'G3'];

app.get('/api/bookings', auth(...ALL_ROLES), (req, res) => {
  const q = V.text(String(req.query.q ?? ''), { max: 80 });
  if (q === null) return bad(res, 'invalid_query', 'Search text is too long');
  const status = String(req.query.status ?? '');
  if (status && !STATUSES.includes(status)) return bad(res, 'invalid_status', 'Unknown status filter');
  const gate = String(req.query.gate ?? '');
  if (gate && !GATES.includes(gate)) return bad(res, 'invalid_gate', 'Unknown gate');
  const page = V.int(req.query.page ?? 1, { min: 1, max: 1000 });
  const pageSize = V.int(req.query.pageSize ?? 10, { min: 5, max: 50 });
  if (page === null || pageSize === null) return bad(res, 'invalid_paging', 'Page and page size must be numbers');

  const result = store.listBookings({ q, status, gate, page, pageSize });
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    bookings: result.rows.map(serializeBooking),
    count: result.total,
    page: result.page,
    pageSize,
    totalPages: result.totalPages,
    counts: result.counts
  });
});

// The type-ahead lists for the guard's form, without shipping fifty whole
// bookings (customs file, timeline, attachments) to fill three comboboxes.
app.get('/api/bookings/suggest', auth(...ALL_ROLES), (req, res) => {
  const { bookings } = store.get();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    plates: [...new Set(bookings.map((b) => b.plate))],
    containers: [...new Set(bookings.map((b) => b.container))],
    drivers: [...new Set(bookings.map((b) => b.driverId).filter(Boolean))]
  });
});

app.get('/api/bookings/:id', auth(...ALL_ROLES), (req, res) => {
  const id = V.text(req.params.id, { max: 40, pattern: /^(bk-(?:\d{3,}|[0-9a-f]{8})|BK-\d{4,6})$/ });
  if (!id) return bad(res, 'invalid_id', 'Booking id is not valid');
  const b = store.findBooking(id);
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Booking not found' });
  res.json({ booking: serializeBooking(b) });
});

/* ---------------- spreadsheet import ---------------- */
// The page reads the sheet and posts its cells here. Parsing stays in the
// browser, but every rule that decides what may enter the bookings list runs
// on the server, so a hand-built request gets the same answers as a file.
const MAX_IMPORT_ROWS = 500;

function prop(value: unknown, key: string): unknown {
  return value && typeof value === 'object' ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
}
function readImport(body: unknown) {
  const rawHeaders = prop(body, 'headers');
  const rawRows = prop(body, 'rows');
  if (!Array.isArray(rawHeaders) || !Array.isArray(rawRows)) return { error: 'invalid_file' } as const;
  const cell = (v: unknown) => (v == null || typeof v === 'object' ? '' : String(v).slice(0, 120));
  return {
    headers: rawHeaders.slice(0, 40).map(cell),
    rows: rawRows.slice(0, MAX_IMPORT_ROWS).map((r: unknown) => (Array.isArray(r) ? r.slice(0, 40).map(cell) : []))
  };
}

function runImport(parsed: { headers: string[]; rows: string[][] }) {
  const map = mapColumns(parsed.headers);
  if (!parsed.headers.some((h) => h.trim())) return { error: 'no_columns' } as const;
  const filled = parsed.rows.filter((r) => r.some((c) => String(c).trim()));
  if (!filled.length) return { error: 'empty_file' } as const;
  if (map.missing.length) return { error: 'missing_columns', missing: map.missing, unknown: map.unknown } as const;
  const existing = store.get().bookings;
  const results = validateRows(filled, map.columns, {
    existingRefs: existing.map((b) => b.ref),
    existingPlates: existing.map((b) => b.plate),
    now: new Date()
  });
  return { map, results } as const;
}

type ImportRow = ReturnType<typeof validateRows>[number];
const publicImportRow = (r: ImportRow) => ({
  rowNo: r.rowNo,
  status: r.status,
  errors: r.errors,
  notes: r.notes,
  data: { ...r.data, arrival: r.data.arrival ? r.data.arrival.toISOString() : null }
});

app.post('/api/bookings/import/preview', auth('supervisor', 'manager'), (req, res) => {
  const parsed = readImport(req.body);
  if (parsed.error) return bad(res, parsed.error, 'The file content is not a readable sheet');
  const run = runImport(parsed);
  if ('error' in run && run.error) return res.status(400).json({ error: run.error, missing: run.missing || [], unknown: run.unknown || [] });
  const summary = run.results.reduce((acc, r) => { acc[r.status] += 1; return acc; }, { ok: 0, warn: 0, error: 0 });
  res.json({ ok: true, unknown: run.map.unknown, columns: run.map.columns, summary, rows: run.results.map(publicImportRow) });
});

function bookingFromImport(data: ImportRow['data'], now: Date, seq: number) {
  if (!data.arrival || data.weightKg === null) throw new Error('Imported booking lacks validated arrival or weight');
  const arrival = data.arrival;
  const booking: Booking = {
    id: 'bk-' + crypto.randomBytes(4).toString('hex'),
    ref: data.ref,
    plate: data.plate,
    driver: { ar: data.driver, en: data.driver },
    phone: data.driverPhone || '',
    company: { ar: data.company, en: data.company },
    container: data.container,
    cargo: { ar: data.cargo || 'بضائع عامة', en: data.cargo || 'General cargo' },
    expectedWeightKg: data.weightKg,
    expectedArrival: arrival.toISOString(),
    appointmentWindow: {
      from: new Date(arrival.getTime() - 15 * 60000).toISOString(),
      to: new Date(arrival.getTime() + 30 * 60000).toISOString()
    },
    driverId: demoDriverId(1000 + seq),
    cargoReleased: true,
    hourlyRate: 850,
    gate: data.gate,
    status: 'expected',
    createdAt: now.toISOString(),
    shippingLine: { ar: 'خط ملاحي غير محدد', en: 'Shipping line not set' },
    sealNo: 'SL-' + String(810000 + seq),
    blNo: 'BL-2026-' + String(5200 + seq),
    dock: 'B1',
    truckType: { ar: 'تريلا', en: 'Trailer' },
    priority: 'normal',
    imported: true,
    searchKey: ''
  };
  booking.searchKey = [
    booking.ref, booking.plate, booking.container,
    booking.company.ar, booking.company.en, booking.driver.ar, booking.driver.en,
    booking.cargo.ar, booking.cargo.en
  ].join(' ').toLowerCase();
  booking.customsFile = buildCustomsFile(booking, seq, now);
  return booking;
}

app.post('/api/bookings/import/commit', auth('supervisor', 'manager'), async (req, res) => {
  const parsed = readImport(req.body);
  if (parsed.error) return bad(res, parsed.error, 'The file content is not a readable sheet');
  const run = runImport(parsed);
  if ('error' in run && run.error) return res.status(400).json({ error: run.error, missing: run.missing || [], unknown: run.unknown || [] });
  const now = new Date();
  const accepted = run.results.filter((r) => r.status !== 'error');
  const created = accepted.map((r, i) => store.addBooking(bookingFromImport(r.data, now, i + 1)));
  if (created.length) {
    await recordTrail({
      actor: actor(req).username,
      action: 'bookings_imported',
      subject: created.map((b) => b.ref).join(', '),
      detail: { count: created.length, skipped: run.results.length - created.length }
    });
  }
  // The sheet reports a booking as created only once it is stored: the guard
  // who opens the list next may be answered by another instance.
  await store.flushed();
  res.json({ ok: true, created: created.map((b) => b.ref), skipped: run.results.length - created.length });
});

/* ---------------- check-in ---------------- */
function readMeasured(body: unknown) {
  const plate = V.text(prop(body, 'plate') ?? '', { max: 24 });
  const container = V.text(prop(body, 'container') ?? '', { max: 24 });
  const sealNo = V.text(prop(body, 'sealNo') ?? '', { max: 40 });
  const driverId = V.text(latinDigits(prop(body, 'driverId') ?? ''), { max: 24 });
  const rawWeight = prop(body, 'weightKg');
  const weightKg = rawWeight === '' || rawWeight == null ? null : V.num(rawWeight, { min: 1, max: 200000 });
  if (plate === null || container === null || driverId === null || sealNo === null) return null;
  if (rawWeight !== '' && rawWeight != null && weightKg === null) return null;
  return { plate, container, driverId, sealNo: sealNo || '', weightKg };
}

app.post('/api/bookings/:id/preview', auth('guard', 'supervisor'), (req, res) => {
  const b = store.findBooking(V.text(req.params.id, { max: 40 }));
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Booking not found' });
  const measured = readMeasured(req.body);
  if (!measured) return bad(res, 'invalid_input', 'Measured values are not valid');
  const result = evaluate(b, measured, new Date());
  res.json({ ...result, suggestedReason: suggestReason(result.failed) });
});

app.post('/api/bookings/:id/checkin', auth('guard'), async (req, res) => {
  const b = store.findBooking(V.text(req.params.id, { max: 40 }));
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Booking not found' });
  if (b.status !== 'expected') return res.status(409).json({ error: 'already_processed', message: 'This booking was already checked in' });
  if (!b.cargoReleased) return res.status(409).json({ error: 'cargo_not_released', message: 'Cargo release is missing for this trip' });
  const measured = readMeasured(req.body);
  if (!measured || !measured.plate || !measured.container || !measured.driverId || measured.weightKg == null) {
    return bad(res, 'invalid_input', 'Plate, container, driver ID and weight are all required');
  }
  const now = new Date();
  const result = evaluate(b, measured, now);
  const ci = store.addCheckin({
    id: 'ci-' + crypto.randomBytes(4).toString('hex'),
    bookingId: b.id,
    plate: measured.plate,
    container: measured.container,
    driverId: measured.driverId,
    weightKg: measured.weightKg,
    at: now.toISOString(),
    checks: result.checks,
    verdict: result.verdict,
    reason: result.verdict === 'mismatch' ? suggestReason(result.failed) : null,
    permitNo: null,
    permitAt: null,
    decision: null,
    decisionNote: null,
    decidedAt: null,
    raisedBy: actor(req).username,
    raisedAt: now.toISOString(),
    by: actor(req).username
  });
  store.updateBooking(b.id, { status: 'checked_in' });
  // The check-in is the event the gate exists for, so it goes in the trail with
  // the escalations and permits rather than living only in the booking timeline.
  await recordTrail({
    actor: actor(req).username,
    action: 'check_in',
    subject: b.ref,
    detail: { checkinId: ci.id, verdict: result.verdict, failed: result.failed, weightKg: measured.weightKg, gate: b.gate }
  });
  // Stored before the guard is told the truck is checked in: the supervisor's
  // queue may be answered by another instance a moment later.
  await store.flushed();
  res.json({ checkin: publicCheckin(ci), ...result });
});

app.post('/api/checkins/:id/permit', auth('guard'), async (req, res) => {
  const ci = store.findCheckin(V.text(req.params.id, { max: 40 }));
  if (!ci) return res.status(404).json({ error: 'not_found', message: 'Check-in not found' });
  if (ci.verdict !== 'ok') return res.status(409).json({ error: 'mismatch_open', message: 'An open mismatch blocks the permit' });
  if (ci.permitNo) return res.status(409).json({ error: 'already_permitted', message: 'A permit was already issued' });
  const b = store.findBooking(ci.bookingId);
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Trip not found' });
  const now = new Date();
  const permitNo = store.nextPermitNo(b.ref);
  store.updateCheckin(ci.id, { permitNo, permitAt: now.toISOString(), decision: 'auto', decidedAt: now.toISOString(), decidedBy: actor(req).username });
  store.updateBooking(b.id, { status: 'permitted' });
  await recordTrail({ actor: actor(req).username, action: 'permit_issued', subject: b.ref, detail: { permitNo, automatic: true } });
  await store.flushed();
  const fresh = store.findBooking(b.id);
  res.json({ checkin: publicCheckin(store.findCheckin(ci.id)), booking: serializeBooking(fresh), waiting: waiting(b, store.findCheckin(ci.id)) });
});

app.post('/api/checkins/:id/escalate', auth('guard'), async (req, res) => {
  const ci = store.findCheckin(V.text(req.params.id, { max: 40 }));
  if (!ci) return res.status(404).json({ error: 'not_found', message: 'Check-in not found' });
  if (ci.permitNo) return res.status(409).json({ error: 'already_permitted', message: 'A permit was already issued' });
  const reason = V.oneOf(prop(req.body, 'reason'), REASONS);
  if (!reason) return bad(res, 'invalid_reason', 'Reason must be one of the listed exception reasons');
  store.updateCheckin(ci.id, { reason, verdict: ci.verdict === 'ok' ? 'mismatch' : ci.verdict });
  store.updateBooking(ci.bookingId, { status: 'exception' });
  const b = store.findBooking(ci.bookingId);
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Trip not found' });
  await recordTrail({ actor: actor(req).username, action: 'exception_raised', subject: b.ref, detail: { reason } });
  await store.flushed();
  res.json({ checkin: publicCheckin(ci) });
});

/* ---------------- supervisor queue ---------------- */
app.get('/api/exceptions', auth('supervisor', 'manager'), (req, res) => {
  escalations.sweep();
  const rows = store.get().bookings.filter((b) => b.status === 'exception').map(serializeBooking);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ exceptions: rows, count: rows.length });
});

app.post('/api/exceptions/:bookingId/decision', auth('supervisor'), async (req, res) => {
  const b = store.findBooking(V.text(req.params.bookingId, { max: 40 }));
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Booking not found' });
  if (b.status !== 'exception') return res.status(409).json({ error: 'not_pending', message: 'This trip is not waiting for a decision' });
  const decision = V.oneOf(prop(req.body, 'decision'), ['approve', 'reject']);
  if (!decision) return bad(res, 'invalid_decision', 'Decision must be approve or reject');
  const rawNote = String(prop(req.body, 'note') ?? '');
  if (rawNote.length > 300) return bad(res, 'note_too_long', 'Keep the note under 300 characters', { field: 'note', max: 300 });
  const note = V.text(rawNote, { max: 300 }) ?? '';
  if (decision === 'reject' && !note) return bad(res, 'note_required', 'A reason is required to reject', { field: 'note' });
  const ci = store.checkinFor(b.id);
  if (!ci) return res.status(409).json({ error: 'no_checkin', message: 'No check-in record for this trip' });
  const now = new Date();
  if (decision === 'approve') {
    const permitNo = store.nextPermitNo(b.ref);
    store.updateCheckin(ci.id, {
      permitNo, permitAt: now.toISOString(), decision: 'approved',
      decisionNote: note, decidedAt: now.toISOString(), decidedBy: actor(req).username
    });
    store.updateBooking(b.id, { status: 'permitted' });
    await recordTrail({ actor: actor(req).username, action: 'exception_approved', subject: b.ref, detail: { note, permitNo, reason: ci.reason } });
  } else {
    store.updateCheckin(ci.id, {
      decision: 'rejected', decisionNote: note, decidedAt: now.toISOString(), decidedBy: actor(req).username
    });
    store.updateBooking(b.id, { status: 'rejected' });
    await recordTrail({ actor: actor(req).username, action: 'exception_rejected', subject: b.ref, detail: { note, reason: ci.reason } });
  }
  // The decision is stored before the supervisor's screen reports it, so the
  // guard's next request cannot read the trip as still waiting.
  await store.flushed();
  res.json({ booking: serializeBooking(store.findBooking(b.id)) });
});

/* ---------------- audit trail ---------------- */
// Master data the gate works from: one row per plate, derived from the
// bookings it has actually seen, so it can never drift from operations.
app.get('/api/registry', auth(...ALL_ROLES), (req, res) => {
  const { bookings } = store.get();
  const byPlate = new Map();
  for (const b of bookings) {
    const row = byPlate.get(b.plate) || {
      plate: b.plate,
      driver: b.driver,
      driverId: b.driverId,
      company: b.company,
      visits: 0,
      exceptions: 0,
      lastAt: null,
      lastStatus: null
    };
    row.visits += 1;
    if (b.status === 'exception' || b.status === 'rejected') row.exceptions += 1;
    const at = b.expectedArrival || b.createdAt || null;
    if (at && (!row.lastAt || new Date(at) > new Date(row.lastAt))) {
      row.lastAt = at;
      row.lastStatus = b.status;
      row.driver = b.driver;
      row.company = b.company;
    }
    byPlate.set(b.plate, row);
  }
  const rows = [...byPlate.values()].sort((a, b) => b.visits - a.visits || a.plate.localeCompare(b.plate));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ rows, count: rows.length });
});

app.get('/api/audit', auth('supervisor', 'manager'), (req, res) => {
  const limit = V.int(req.query.limit ?? 50, { min: 1, max: 200 });
  if (limit === null) return bad(res, 'invalid_limit', 'Limit must be a number between 1 and 200');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ entries: audit.list(limit), chain: audit.verify() });
});



/* ---------------- profile and settings ---------------- */
app.get('/api/profile', auth(...ANY_ROLE), (req, res) => {
  const u = findUser(actor(req).username);
  if (!u) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ profile: publicProfile(u) });
});

app.put('/api/profile', auth(...ANY_ROLE), (req, res) => {
  const u = findUser(actor(req).username);
  if (!u) return res.status(404).json({ error: 'not_found' });
  const body: unknown = req.body;
  const patch: Partial<User> = {};
  const name = prop(body, 'name');
  if (name !== undefined) {
    const arRaw = prop(name, 'ar');
    const enRaw = prop(name, 'en');
    const ar = V.text(arRaw, { max: 60, min: 2 });
    const en = V.text(enRaw, { max: 60, min: 2 });
    if (!ar || !en) {
      const tooLong = [arRaw, enRaw].some((v) => typeof v === 'string' && v.trim().length > 60);
      return bad(res, tooLong ? 'name_too_long' : 'invalid_name',
        tooLong ? 'Keep each name under 60 characters' : 'Name is required in both languages',
        { field: 'name', max: 60 });
    }
    patch.name = { ar, en };
  }
  const phoneRaw = prop(body, 'phone');
  if (phoneRaw !== undefined) {
    const phone = V.text(phoneRaw, { pattern: /^\+?[0-9]{8,15}$/ });
    if (!phone) return bad(res, 'invalid_phone', 'Phone must be 8 to 15 digits');
    patch.phone = phone;
  }
  const lang = prop(body, 'lang');
  if (lang !== undefined) {
    if (lang !== 'ar' && lang !== 'en') return bad(res, 'invalid_lang', 'Language must be ar or en');
    patch.lang = lang;
  }
  const shift = prop(body, 'shift');
  if (shift !== undefined && u.role === 'guard') {
    if (shift !== 'morning' && shift !== 'evening' && shift !== 'night') return bad(res, 'invalid_shift', 'Unknown shift');
    patch.shift = shift;
  }
  const gate = prop(body, 'gate');
  if (gate !== undefined && u.role === 'guard') {
    const value = V.oneOf(gate, GATES);
    if (!value) return bad(res, 'invalid_gate', 'Unknown gate');
    patch.gate = value;
  }
  const grace = prop(body, 'graceMinutes');
  if (grace !== undefined && u.role === 'manager') {
    const n = V.int(grace, { min: 0, max: 240 });
    if (n === null) return bad(res, 'invalid_grace', 'Grace must be 0 to 240 minutes');
    patch.graceMinutes = n;
  }
  const rate = prop(body, 'hourlyRate');
  if (rate !== undefined && u.role === 'manager') {
    const n = V.num(rate, { min: 1, max: 100000 });
    if (n === null) return bad(res, 'invalid_rate', 'Hourly rate must be between 1 and 100,000 EGP', { field: 'hourlyRate', min: 1, max: 100000 });
    patch.hourlyRate = Math.round(n * 100) / 100;
  }
  const preferences = prop(body, 'notify');
  if (preferences !== undefined) {
    if (typeof preferences !== 'object' || preferences === null || Array.isArray(preferences)) return bad(res, 'invalid_notify', 'Notification settings must be an object');
    const next = { ...u.notify };
    for (const key of NOTIFY_KINDS) {
      const value = prop(preferences, key);
      if (value === undefined) continue;
      if (typeof value !== 'boolean') return bad(res, 'invalid_notify', 'Notification settings must be true or false');
      next[key] = value;
    }
    patch.notify = next;
  }

  Object.assign(u, patch);
  void recordTrail({ actor: u.username, action: 'profile_updated', subject: u.username, detail: { fields: Object.keys(patch) } });
  res.json({ profile: publicProfile(u) });
});

app.post('/api/profile/password', auth(...ANY_ROLE), (req, res) => {
  const u = findUser(actor(req).username);
  if (!u) return res.status(404).json({ error: 'not_found' });
  const current = V.text(prop(req.body, 'current'), { min: 1, max: 200 }) ?? '';
  const next = V.text(prop(req.body, 'next'), { min: 1, max: 200 }) ?? '';
  if (!verifyPassword(current, u.passwordHash)) return bad(res, 'wrong_password', 'The current password is not correct');
  if (next.length < 8) return bad(res, 'weak_password', 'The new password must be at least 8 characters');
  if (next === current) return bad(res, 'same_password', 'Choose a different password');
  u.passwordHash = hashPassword(next);
  void recordTrail({ actor: u.username, action: 'password_changed', subject: u.username, detail: null });
  res.json({ ok: true });
});

app.post('/api/profile/avatar', auth(...ANY_ROLE), upload.single('file'), (req, res) => {
  const u = findUser(actor(req).username);
  if (!u) return res.status(404).json({ error: 'not_found' });
  if (!req.file) return bad(res, 'no_file', 'Attach an image');
  const kind = sniffType(req.file.buffer);
  if (!kind || !kind.startsWith('image/')) return bad(res, 'invalid_type', 'The picture must be a PNG, JPEG or WebP image');
  if (req.file.size > 2 * 1024 * 1024) return bad(res, 'too_large', 'The picture must be under 2 MB');
  const id = 'av-' + u.username;
  fs.writeFileSync(path.join(UPLOAD_DIR, id + '.' + kind.split('/')[1]), req.file.buffer);
  u.avatar = id;
  void recordTrail({ actor: u.username, action: 'avatar_updated', subject: u.username, detail: { type: kind } });
  res.json({ profile: publicProfile(u) });
});

app.get('/api/profile/avatar/:username', auth(...ANY_ROLE), (req, res) => {
  const u = findUser(String(req.params.username));
  if (!u || !u.avatar) return res.status(404).json({ error: 'not_found' });
  const dir = fs.readdirSync(UPLOAD_DIR).find((f) => f.startsWith(u.avatar + '.'));
  if (!dir) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(UPLOAD_DIR, dir));
});

/* ---------------- notifications ---------------- */
app.get('/api/notifications', auth(...ALL_ROLES), (req, res) => {
  const s = actor(req);
  res.setHeader('Cache-Control', 'no-store');
  const me = findUser(s.username);
  res.json(notify.listFor(s.username, s.role, me ? me.notify : null));
});

app.post('/api/notifications/read-all', auth(...ALL_ROLES), (req, res) => {
  const s = actor(req);
  res.json({ marked: notify.markAll(s.username, s.role) });
});

app.post('/api/notifications/:id/read', auth(...ALL_ROLES), (req, res) => {
  const s = actor(req);
  if (!notify.markRead(s.username, req.params.id ?? '')) return res.status(404).json({ error: 'not_found' });
  res.json({ ok: true });
});


app.get('/api/bookings/:id/timeline', auth(...ALL_ROLES), (req, res) => {
  const b = store.findBooking(V.text(req.params.id, { max: 40 }));
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Booking not found' });
  const entries = audit
    .list(500)
    .filter((e) => e.subject === b.ref)
    .sort((x, y) => (Date.parse(y.at ?? '') - Date.parse(x.at ?? '')))
    .map((e) => ({ at: e.at, actor: e.actor, action: e.action, detail: e.detail }));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ entries });
});

/* ---------------- reports and dashboard ---------------- */
function shiftNumbers() {
  const { bookings, checkins } = store.get();
  const permitted = bookings.filter((b) => b.status === 'permitted');
  const withPermit = checkins.filter((c) => c.permitNo && c.permitAt);
  const permitMinutes = withPermit.map((c) => ((Date.parse(c.permitAt ?? '') - Date.parse(c.at ?? ''))) / 60000).filter((n) => n >= 0);
  const avg = (arr: number[]) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0);
  const reasonCounts: Record<string, number> = {};
  for (const c of checkins) if (c.reason) reasonCounts[c.reason] = (reasonCounts[c.reason] || 0) + 1;
  const reasonRows = Object.entries(reasonCounts)
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);
  return { bookings, checkins, permitted, withPermit, permitMinutes, avg, reasonRows };
}

// Hour buckets are Cairo hours: the server runs in UTC, so getHours() would be
// three hours off in summer and two in winter.
const cairoHour = (iso: string | null) => {
  const d = new Date(iso ?? '');
  if (Number.isNaN(d.getTime())) return 0;
  return Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Cairo' }).format(d));
};

app.get('/api/reports', auth('supervisor', 'manager'), (req, res) => {
  const { bookings, permitted, withPermit, permitMinutes, avg, reasonRows } = shiftNumbers();
  const hours = [...new Set(bookings.map((b) => cairoHour(b.expectedArrival)))].sort((a, b) => a - b);
  res.json({
    expectedToday: bookings.length,
    enteredToday: permitted.length,
    waiting: bookings.filter((b) => b.status === 'expected').length,
    exceptionsPending: bookings.filter((b) => b.status === 'exception').length,
    rejectedToday: bookings.filter((b) => b.status === 'rejected').length,
    avgCheckinMinutes: avg(permitMinutes),
    topReason: reasonRows[0]?.reason || null,
    reasonRows,
    byHour: hours.map((h) => ({
      hour: h,
      entered: withPermit.filter((c) => cairoHour(c.permitAt) === h).length,
      expected: bookings.filter((b) => cairoHour(b.expectedArrival) === h).length
    })),
    generatedAt: new Date().toISOString()
  });
});

function dashboardPayload() {
  escalations.sweep();
  const { bookings, checkins, permitted, withPermit, permitMinutes, avg, reasonRows } = shiftNumbers();
  const totalReasons = reasonRows.reduce((a, r) => a + r.count, 0) || 1;

  const arrivalMinutes = withPermit
    .map((c) => {
      const b = store.findBooking(c.bookingId);
      return b ? ((Date.parse(c.permitAt ?? '') - Date.parse(b.expectedArrival ?? ''))) / 60000 : null;
    })
    .filter((n): n is number => n !== null && n >= 0);

  const companies = new Map<string, {name: Localized; bookings: number; late: number; delays: number[]}>();
  for (const b of bookings) {
    const key = b.company.en;
    const row = companies.get(key) ?? { name: b.company, bookings: 0, late: 0, delays: [] };
    companies.set(key, row);
    row.bookings += 1;
    const ci = store.checkinFor(b.id);
    const timing = ci?.checks?.find((c) => c.key === 'window');
    if (timing && timing.lateMin != null) {
      row.delays.push(timing.lateMin);
      if (timing.lateMin > 30) row.late += 1;
    }
  }

  const hours = [...new Set(bookings.map((b) => cairoHour(b.expectedArrival)))].sort((a, b) => a - b);
  return {
    expectedToday: bookings.length,
    enteredToday: permitted.length,
    waiting: bookings.filter((b) => b.status === 'expected').length,
    exceptionsPending: bookings.filter((b) => b.status === 'exception').length,
    rejectedToday: bookings.filter((b) => b.status === 'rejected').length,
    exceptionsTotal: checkins.filter((c) => c.reason).length,
    avgPermitMinutes: avg(permitMinutes),
    avgArrivalToPermitMinutes: avg(arrivalMinutes),
    topReason: reasonRows[0]?.reason || null,
    reasonRows: reasonRows.map((r) => ({ ...r, share: Math.round((r.count / totalReasons) * 100) })),
    companies: [...companies.values()]
      .map((r) => ({ name: r.name, bookings: r.bookings, late: r.late, avgDelayMin: avg(r.delays) }))
      .sort((a, b) => b.avgDelayMin - a.avgDelayMin || b.late - a.late),
    hourly: hours.map((h) => ({
      hour: h,
      expected: bookings.filter((b) => cairoHour(b.expectedArrival) === h).length,
      entered: withPermit.filter((c) => cairoHour(c.permitAt) === h).length
    })),
    generatedAt: new Date().toISOString()
  };
}

app.get('/api/dashboard', auth('manager'), (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(dashboardPayload());
});

/* ---------------- revenue and lane utilisation ---------------- */
app.get('/api/analytics', auth('supervisor', 'manager'), (req, res) => {
  const date = slots.parseDateKey(req.query.date) || slots.cairoDateKey();
  res.setHeader('Cache-Control', 'no-store');
  res.json(analyticsPayload(date));
});

/* ---------------- live gate queue ---------------- */
// Live gate board: every lane is listed even when it is idle, with the truck
// standing at it right now and how long it has been there, so a supervisor can
// read the gate at a glance instead of adding up rows.
app.get('/api/queue', auth(...ALL_ROLES), (req, res) => {
  escalations.sweep();
  const now = Date.now();
  type QueueTruck = {ref: string; plate: string; company: Localized; status: Status; waitMin: number};
  const buckets = new Map<string, QueueTruck[]>();
  const standing = new Map<string, {ref: string; plate: string; company: Localized; driver: Localized; reason: string | null; standingMin: number; at: number}>();
  // A truck with an open check-in is physically at the barrier; it is shown
  // there and must not also appear in the queue behind it, or the lane counts
  // twice for the same plate.
  const atBarrier = new Set(
    store.get().checkins
      .filter((c) => !c.permitAt && c.decision !== 'rejected')
      .map((c) => c.bookingId)
  );
  for (const b of store.get().bookings) {
    if (b.status !== 'expected' && b.status !== 'exception') continue;
    if (atBarrier.has(b.id)) continue;
    const from = new Date(b.appointmentWindow?.from || b.expectedArrival).getTime();
    if (from > now) continue;
    const waitMin = Math.max(0, Math.round((now - from) / 60000));
    const queue = buckets.get(b.gate) ?? [];
    queue.push({ ref: b.ref, plate: b.plate, company: b.company, status: b.status, waitMin });
    buckets.set(b.gate, queue);
  }
  // Trucks that are physically at a gate: checked in, not yet decided.
  for (const c of store.get().checkins) {
    if (c.permitAt || c.decision === 'rejected') continue;
    const b = store.findBooking(c.bookingId);
    if (!b) continue;
    const at = new Date(c.at).getTime();
    const cur = standing.get(b.gate);
    if (!cur || at > cur.at) {
      standing.set(b.gate, {
        ref: b.ref,
        plate: b.plate,
        company: b.company,
        driver: b.driver,
        reason: c.reason || null,
        standingMin: Math.max(0, Math.round((now - at) / 60000)),
        at: at
      });
    }
  }
  const gates = GATES.map((gate) => {
    const trucks = (buckets.get(gate) || []).sort((a, b) => b.waitMin - a.waitMin);
    const cur = standing.get(gate) || null;
    const current = cur ? { ref: cur.ref, plate: cur.plate, company: cur.company, driver: cur.driver, reason: cur.reason, standingMin: cur.standingMin } : null;
    return {
      gate,
      waiting: trucks.length,
      avgWaitMin: trucks.length ? Math.round(trucks.reduce((a, t) => a + t.waitMin, 0) / trucks.length) : 0,
      current,
      trucks
    };
  });
  res.json({ gates, totalWaiting: gates.reduce((a, g) => a + g.waiting, 0), generatedAt: new Date().toISOString() });
});

/* ---------------- attachments ---------------- */
app.post('/api/bookings/:id/attachments', auth('guard', 'supervisor'), (req, res) => {
  upload.array('files', MAX_FILES)(req, res, async (err) => {
    if (err) {
      const code = err.code === 'LIMIT_FILE_SIZE' ? 'file_too_large'
        : err.code === 'LIMIT_FILE_COUNT' ? 'too_many_files'
        : 'upload_failed';
      return res.status(400).json({ error: code, message: 'Upload rejected', maxBytes: MAX_FILE_BYTES, maxFiles: MAX_FILES });
    }
    const booking = store.findBooking(V.text(req.params.id, { max: 40 }));
    if (!booking) return res.status(404).json({ error: 'not_found', message: 'Booking not found' });
    const stage = V.oneOf(prop(req.body, 'stage'), ['document', 'evidence'] as const);
    if (!stage) return bad(res, 'invalid_stage', 'Stage must be document or evidence');
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) return bad(res, 'no_files', 'No files in the request');

    const existing = store.attachmentsFor(booking.id).length;
    if (existing + files.length > 12) {
      return res.status(400).json({ error: 'too_many_files', message: 'This booking already holds the maximum number of files', maxFiles: 12 });
    }

    // Validate by content: the bytes decide the type, never the filename or the header alone.
    for (const f of files) {
      const detected = sniffType(f.buffer);
      if (!detected) {
        return res.status(415).json({
          error: 'unsupported_content',
          message: 'The file content is not a JPG, PNG, WebP or PDF',
          filename: safeFilename(f.originalname)
        });
      }
      if (f.mimetype && Object.hasOwn(ALLOWED_UPLOADS, f.mimetype) && f.mimetype !== detected) {
        return res.status(415).json({
          error: 'content_mismatch',
          message: 'The file says ' + f.mimetype + ' but the bytes are ' + detected,
          filename: safeFilename(f.originalname)
        });
      }
    }

    const created = files.map((f) => {
      const mimeType = sniffType(f.buffer);
      if (!mimeType) throw new Error('Validated upload type went missing');
      const id = crypto.randomUUID();
      fs.writeFileSync(path.join(UPLOAD_DIR, id + ALLOWED_UPLOADS[mimeType]), f.buffer);
      return store.addAttachment({
        id,
        bookingId: booking.id,
        stage,
        filename: safeFilename(f.originalname),
        mimeType,
        size: f.size,
        uploadedBy: actor(req).username,
        uploadedAt: new Date().toISOString()
      });
    });
    await recordTrail({
      actor: actor(req).username,
      action: 'evidence_uploaded',
      subject: booking.ref,
      detail: { count: created.length, stage, files: created.map((a) => a.filename) }
    });
    await store.flushed();
    res.json({ attachments: created, booking: serializeBooking(store.findBooking(booking.id)) });
  });
});

app.get('/api/files/:id', auth(...ALL_ROLES), (req, res) => {
  const a = store.findAttachment(V.text(req.params.id, { max: 60, pattern: /^[0-9a-f-]{36}$/ }));
  if (!a) return res.status(404).json({ error: 'not_found', message: 'File not found' });
  const file = path.join(UPLOAD_DIR, a.id + ALLOWED_UPLOADS[a.mimeType]);
  if (!fs.existsSync(file)) return res.status(410).json({ error: 'gone', message: 'The stored file is missing' });
  res.setHeader('Content-Type', a.mimeType);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Content-Disposition', "inline; filename*=UTF-8''" + encodeURIComponent(a.filename));
  fs.createReadStream(file).pipe(res);
});

app.delete('/api/attachments/:id', auth('guard', 'supervisor'), async (req, res) => {
  const a = store.findAttachment(V.text(req.params.id, { max: 60, pattern: /^[0-9a-f-]{36}$/ }));
  if (!a) return res.status(404).json({ error: 'not_found', message: 'File not found' });
  const booking = store.findBooking(a.bookingId);
  if (booking && booking.status === 'permitted') {
    return res.status(409).json({ error: 'booking_closed', message: 'Files are locked once the permit is issued' });
  }
  store.removeAttachment(a.id);
  const file = path.join(UPLOAD_DIR, a.id + ALLOWED_UPLOADS[a.mimeType]);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  await recordTrail({ actor: actor(req).username, action: 'evidence_removed', subject: booking?.ref || a.bookingId, detail: { filename: a.filename } });
  await store.flushed();
  res.json({ ok: true });
});

/* ---------------- waiting statement (staff) ---------------- */
function statementPayload(b: Booking, ci: Checkin) {
  const { minutes, billableMinutes, rate, amount } = waiting(b, ci);
  return {
    trip: { ref: b.ref, company: { ar: b.company.ar, en: b.company.en }, plate: b.plate, container: b.container, gate: b.gate },
    statement: {
      minutes, billableMinutes, rate, amount,
      graceMinutes: WAITING_GRACE_MIN,
      arrivalAt: ci.at,
      permitAt: ci.permitAt,
      permitNo: ci.permitNo,
      issuedAt: new Date().toISOString()
    }
  };
}

app.get('/api/trips/:ref/statement', auth(...ALL_ROLES), (req, res) => {
  const b = store.findBooking(V.text(req.params.ref, { max: 20, pattern: /^BK-\d{4,6}$/ }));
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Booking not found' });
  const ci = store.checkinFor(b.id);
  if (!ci || !ci.permitAt) return res.status(409).json({ error: 'no_permit_yet', message: 'No permit yet, nothing to bill' });
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.json(statementPayload(b, ci));
});

/* ---------------- users and roles ----------------
   The matrix is written from the guards on the routes above, so what the screen
   says a role can do is what the API actually allows, not a separate opinion. */
const CAPABILITIES = [
  { key: 'see_bookings', roles: ['guard', 'supervisor', 'manager'] },
  { key: 'check_in', roles: ['guard'] },
  { key: 'issue_permit', roles: ['guard'] },
  { key: 'raise_exception', roles: ['guard'] },
  { key: 'decide_exception', roles: ['supervisor'] },
  { key: 'attach_evidence', roles: ['guard', 'supervisor'] },
  { key: 'import_bookings', roles: ['supervisor', 'manager'] },
  { key: 'customs_file', roles: ['supervisor', 'manager'] },
  { key: 'view_reports', roles: ['supervisor', 'manager'] },
  { key: 'view_audit', roles: ['supervisor', 'manager'] },
  { key: 'view_dashboard', roles: ['manager'] },
  { key: 'edit_own_profile', roles: ['guard', 'supervisor', 'manager'] }
];

app.get('/api/users', auth('manager'), (req, res) => {
  const lastSeen = new Map();
  for (const e of audit.list(500)) {
    if (e.action === 'login_ok' && !lastSeen.has(e.actor)) lastSeen.set(e.actor, e.at);
  }
  const users = USERS.map((u) => ({
    username: u.username,
    role: u.role,
    name: u.name,
    phone: u.phone || null,
    lastLoginAt: lastSeen.get(u.username) || null
  }));
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    users,
    roles: ['guard', 'supervisor', 'manager'],
    capabilities: CAPABILITIES,
    generatedAt: new Date().toISOString()
  });
});

/* ---------------- weighbridge log ----------------
   The weight is typed in at check-in from the printed weighbridge ticket; this
   is the log of those captures and how each one drove the gate decision. */
app.get('/api/weighbridge', auth(...ALL_ROLES), (req, res) => {
  const rows = store.get().checkins.map((c) => {
    const b = store.findBooking(c.bookingId);
    const w = (c.checks || []).find((k) => k.key === 'weight') || null;
    return {
      at: c.at,
      ref: b ? b.ref : c.bookingId,
      plate: c.plate,
      container: c.container,
      gate: b ? b.gate : null,
      expectedKg: w ? w.expected : (b ? b.expectedWeightKg : null),
      actualKg: c.weightKg ?? null,
      diffKg: w ? w.diffKg : null,
      diffPct: w ? w.diffPct : null,
      within: w ? !!w.ok : false,
      verdict: c.verdict,
      decision: c.decision,
      reason: c.reason,
      by: c.by
    };
  }).sort((x, y) => (Date.parse(y.at ?? '') - Date.parse(x.at ?? '')));
  const weighed = rows.length;
  const within = rows.filter((r) => r.within).length;
  const outside = weighed - within;
  const pcts = rows.map((r) => Math.abs(r.diffPct || 0));
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    rows,
    summary: {
      weighed,
      within,
      outside,
      avgAbsPct: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 1000) / 10 : 0,
      tolerancePct: WEIGHT_TOLERANCE * 100
    },
    generatedAt: new Date().toISOString()
  });
});

/* ---------------- appointment board ---------------- */
app.get('/api/appointments', auth(...ALL_ROLES), (req, res) => {
  res.json({
    appointments: store.get().bookings.map((b) => ({
      id: b.id, ref: b.ref, plate: b.plate, company: b.company, cargo: b.cargo, gate: b.gate,
      dock: b.dock, status: b.status, cargoReleased: b.cargoReleased,
      appointmentWindow: b.appointmentWindow, expectedArrival: b.expectedArrival
    })),
    count: store.get().bookings.length
  });
});

app.post('/api/appointments/:id/window', auth('guard', 'supervisor', 'manager'), async (req, res) => {
  const b = store.findBooking(V.text(req.params.id, { max: 40 }));
  if (!b) return res.status(404).json({ error: 'not_found', message: 'Booking not found' });
  if (!b.cargoReleased) return res.status(409).json({ error: 'cargo_not_released', message: 'Cargo release comes before a slot' });
  const from = new Date(String(prop(req.body, 'from') ?? ''));
  if (Number.isNaN(from.getTime())) return bad(res, 'invalid_time', 'A valid ISO time is required', { field: 'from' });
  const now = Date.now();
  if (from.getTime() < now - 3600_000 || from.getTime() > now + 30 * 24 * 3600_000) {
    return bad(res, 'time_out_of_range', 'Pick a time within the next 30 days');
  }
  store.updateBooking(b.id, {
    expectedArrival: from.toISOString(),
    appointmentWindow: { from: from.toISOString(), to: new Date(from.getTime() + 30 * 60000).toISOString() }
  });
  await recordTrail({ actor: actor(req).username, action: 'slot_reserved', subject: b.ref, detail: { from: from.toISOString() } });
  await store.flushed();
  res.json({ ok: true, booking: serializeBooking(store.findBooking(b.id)) });
});

/* ---------------- carrier self-booking ----------------
   A shipping office signs in with its own account and books a gate slot for a
   truck. The slot grid is the gate's real capacity (three lanes, a slot every
   half hour, three trucks per slot), and the booking it creates is the booking
   the guard sees at the barrier. */
const carrierWriteLimit = limiter({ windowMs: 60_000, max: 20, name: 'carrier' });

function carrierCompany(req: Request) {
  const me = findUser(actor(req).username);
  return me && me.company ? me.company : null;
}

app.get('/api/carrier/slots', auth('carrier'), (req, res) => {
  const date = slots.parseDateKey(req.query.date) || slots.cairoDateKey();
  const payload = slots.slotsFor(date, store.get().bookings);
  if (!payload) return bad(res, 'date_out_of_range', 'Pick a date in the next two weeks', { field: 'date' });
  res.setHeader('Cache-Control', 'no-store');
  res.json(payload);
});

app.get('/api/carrier/bookings', auth('carrier'), (req, res) => {
  const company = carrierCompany(req);
  const me = actor(req).username;
  const rows = store.get().bookings
    .filter((b) => (company && b.company && b.company.en === company.en) || b.bookedBy === me)
    .sort((a, b) => (Date.parse(a.expectedArrival ?? '') - Date.parse(b.expectedArrival ?? '')));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ bookings: rows.map(serializeBooking), company, count: rows.length, today: slots.cairoDateKey() });
});

app.post('/api/carrier/book', auth('carrier'), carrierWriteLimit, async (req, res) => {
  const account = carrierCompany(req);
  if (!account) return res.status(403).json({ error: 'no_company', message: 'This account has no company' });
  // A carrier can name the company on the booking itself (demo: «شركة تجريبية»);
  // the account's company stands when the field is left empty.
  const typed = String(prop(req.body, 'company') || '').trim().slice(0, 80);
  const company = typed ? { ar: typed, en: typed } : account;
  const date = slots.parseDateKey(prop(req.body, 'date'));
  if (!date) return bad(res, 'invalid_date', 'Pick a valid date', { field: 'date' });
  const gate = V.oneOf(prop(req.body, 'gate'), slots.GATE_IDS);
  if (!gate) return bad(res, 'invalid_gate', 'Unknown gate', { field: 'gate' });
  const fromDate = new Date(String(prop(req.body, 'from') || ''));
  if (Number.isNaN(fromDate.getTime())) return bad(res, 'invalid_slot', 'Pick a slot', { field: 'slot' });

  const bookings = store.get().bookings;
  const { errors, value } = slots.validateBooking(req.body, { bookings, date, gate, from: fromDate.toISOString() });
  const first = errors[0];
  if (first) {
    return res.status(400).json({ error: first.code, message: 'This booking was not accepted', field: first.field, errors });
  }
  const day = slots.slotsFor(date, bookings);
  const slot = day?.gates.find((g) => g.gate === gate)?.slots.find((s) => s.from === fromDate.toISOString());
  if (!slot) return bad(res, 'slot_outside_grid', 'That slot is not on the gate grid', { field: 'slot' });

  // The number comes from the store's own counter, so two carriers booking on
  // two instances at the same moment cannot land on the same reference.
  const { id, ref } = await store.allocBookingNumbers();
  const booking = slots.buildCarrierBooking({ id, ref, slot, value, company });
  store.addBooking({ ...booking, bookedBy: actor(req).username });
  await recordTrail({ actor: actor(req).username, action: 'slot_reserved', subject: ref, detail: { gate, from: slot.from, source: 'carrier', company: company.en } });
  // Stored before the office is shown its reference: the guard's list may be
  // answered by another instance a second later.
  await store.flushed();
  notify.raise('booking_created', ref, booking.id);
  res.status(201).json({ booking: serializeBooking(store.findBooking(booking.id) ?? booking) });
});

/* ---------------- demo reset ---------------- */
// Puts the seeded shift back: bookings, decisions, permits, customs files,
// attachments, notifications and escalations. The manager is the only role that
// can do it, and the reset itself is written to the audit trail.
app.post('/api/demo/reset', auth('manager'), async (req, res) => {
  // Awaited: the reset puts the counter back on the seed, and the entry below
  // has to be numbered from that seed, not from the trail it just cleared.
  const { removed } = await store.reset();
  // The files behind the cleared photos go with the records, so a reset demo
  // cannot show a visitor the evidence from the one before it.
  for (const a of removed) {
    const file = path.join(UPLOAD_DIR, a.id + ALLOWED_UPLOADS[a.mimeType]);
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch (e: unknown) {
      console.error('reset: could not delete ' + a.id, e instanceof Error ? e.message : e);
    }
  }
  notify.reset();
  escalations.reset();
  await recordTrail({ actor: actor(req).username, action: 'demo_reset', subject: 'demo', detail: { at: new Date().toISOString(), attachmentsRemoved: removed.length } });
  await store.flushed();
  res.json({ ok: true, at: new Date().toISOString(), bookings: store.get().bookings.length });
});

/* ---------------- dispatcher queue link ----------------
   A haulier's dispatcher does not install an app and does not have a login.
   The office gets a signed link it can send on WhatsApp; the page behind it
   shows only that company's trucks, where they stand in the lane and how long
   they have been waiting, and nothing else. */
app.get('/api/queue/link', auth('carrier', 'supervisor', 'manager'), (req, res) => {
  const me = findUser(actor(req).username);
  if (!me) return res.status(404).json({ error: 'not_found' });
  const company = me.company ? me.company.en : null;
  if (!company) return bad(res, 'no_company', 'This account has no company');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ company: me.company, url: '/now/' + queueToken(company), expiresInDays: 7 });
});

/* ---------------- trucks past their slot ---------------- */
app.get('/api/escalations', auth(...ALL_ROLES), (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ escalations: escalations.list(), graceMin: escalations.GRACE_MIN, criticalMin: escalations.CRITICAL_MIN });
});

app.post('/api/escalations/:ref/ack', auth('supervisor', 'manager'), (req, res) => {
  const ref = V.text(req.params.ref, { max: 20 });
  if (!ref) return bad(res, 'invalid_ref', 'Booking reference is not valid');
  const note = V.text(prop(req.body, 'note') ?? '', { max: 200 }) ?? '';
  const entry = escalations.ack(ref, actor(req).username, note);
  if (!entry) return res.status(404).json({ error: 'not_found', message: 'No open escalation for this trip' });
  void recordTrail({ actor: actor(req).username, action: 'escalation_cleared', subject: ref, detail: { note, lateMin: entry.lateMin, level: entry.level } });
  res.json({ escalation: entry });
});

/* ---------------- public: driver pass, cargo status, QR ---------------- */
const publicRead = limiter({ windowMs: 60_000, max: 120, name: 'public' });

app.get('/api/public/queue/:token', publicRead, (req, res) => {
  const company = companyFromQueueToken(V.text(req.params.token, { max: 400 }) || '');
  if (!company) return res.status(404).json({ error: 'invalid_or_expired_link', message: 'This link is not valid or has expired' });
  const now = Date.now();
  const gates = GATES.map((gate) => {
    const rows = store.get().bookings
      .filter((b) => b.gate === gate && b.company.en === company && (b.status === 'expected' || b.status === 'exception'))
      .map((b) => {
        const from = new Date(b.appointmentWindow?.from || b.expectedArrival).getTime();
        return {
          ref: b.ref,
          plate: b.plate,
          status: b.status,
          waitMin: Math.max(0, Math.round((now - from) / 60000)),
          windowTo: b.appointmentWindow?.to || b.expectedArrival,
          late: now > new Date(b.appointmentWindow?.to || b.expectedArrival).getTime()
        };
      })
      .sort((a, b) => b.waitMin - a.waitMin);
    return { gate, waiting: rows.length, trucks: rows.map((t, i) => ({ ...t, position: i + 1 })) };
  });
  res.setHeader('Cache-Control', 'no-store');
  const companyName = USERS.find((user) => user.company?.en === company)?.company ?? { ar: company, en: company };
  res.json({ company: companyName, gates, total: gates.reduce((n, g) => n + g.waiting, 0), generatedAt: new Date().toISOString() });
});

// The statement is sent to the haulier and printed, so it has to open without a
// session: the link carries a signed, expiring token like the driver's pass.
app.get('/api/public/statement/:token', publicRead, (req, res) => {
  const b = bookingFromToken(V.text(req.params.token, { max: 400 }) || '', 'statement');
  if (!b) return res.status(404).json({ error: 'invalid_or_expired_link', message: 'This link is not valid or has expired' });
  const ci = store.checkinFor(b.id);
  if (!ci || !ci.permitAt) return res.status(409).json({ error: 'no_permit_yet', message: 'No permit yet, nothing to bill' });
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.json(statementPayload(b, ci));
});


app.get('/api/public/trip/:token', publicRead, (req, res) => {
  const b = bookingFromToken(V.text(req.params.token, { max: 400 }));
  if (!b) {
    return res.status(404).json({ error: 'invalid_or_expired_link', message: 'This link is not valid or has expired' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.json({ trip: publicTrip(b), expiresInDays: 14 });
});

app.get('/api/public/trip/:token/qr.svg', publicRead, async (req, res) => {
  const b = bookingFromToken(V.text(req.params.token, { max: 400 }));
  if (!b) return res.status(404).json({ error: 'invalid_or_expired_link', message: 'This link is not valid or has expired' });
  const url = publicBase(req) + '/pass/' + req.params.token;
  try {
    const svg = await QRCode.toString(url, { type: 'svg', margin: 1, width: 220, errorCorrectionLevel: 'M' });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  } catch {
    res.status(500).json({ error: 'qr_failed', message: 'QR generation failed' });
  }
});

/* ---------------- public API v1 (office pulls its own trips) ---------------- */
const apiLimit = limiter({
  windowMs: 60_000,
  max: 60,
  name: 'v1',
  by: (req) => String(req.headers.authorization || req.ip)
});

app.get('/api/v1/trips', apiLimit, (req, res) => {
  const key = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const client = API_CLIENTS[key];
  if (!client) {
    return res.status(401).json({
      error: 'invalid_api_key',
      message: 'Send Authorization: Bearer <key>. Docs at /docs'
    });
  }
  const sinceRaw = req.query.since ? String(req.query.since) : '';
  let since = null;
  if (sinceRaw) {
    since = new Date(sinceRaw);
    if (Number.isNaN(since.getTime())) return bad(res, 'invalid_since', 'since must be an ISO date');
  }
  const page = V.int(req.query.page ?? 1, { min: 1, max: 1000 }) ?? 1;
  const pageSize = V.int(req.query.pageSize ?? 20, { min: 1, max: 100 }) ?? 20;
  const all = store.get().bookings
    .filter((b) => !since || new Date(b.expectedArrival) >= since)
    .sort((a, b) => (Date.parse(a.expectedArrival ?? '') - Date.parse(b.expectedArrival ?? '')));
  const start = (page - 1) * pageSize;
  const rows = all.slice(start, start + pageSize).map((b) => {
    const t = publicTrip(b);
    return {
      ref: t.ref,
      plate: t.plate,
      container: t.container,
      company: t.company.en,
      status: t.status,
      gate: t.gate,
      window_from: t.appointmentWindow.from,
      window_to: t.appointmentWindow.to,
      permit_no: t.permitNo,
      reason: t.reason,
      waiting_minutes: t.waiting.minutes,
      waiting_amount_egp: t.waiting.amount
    };
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ office: client, count: all.length, page, pageSize, totalPages: Math.max(1, Math.ceil(all.length / pageSize)), trips: rows });
});

/* ---------------- docs config (the key is never in the client bundle) ---------------- */
app.get('/api/docs/config', auth('supervisor', 'manager'), (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    apiKey: API_KEY,
    baseUrl: publicBase(req),
    publicEndpoints: ['/api/public/trip/{token}'],
    tokenTtlDays: TOKEN_TTL_SECONDS / 86400
  });
});


/* ---------------- customs files (the broker's view) ---------------- */
const fileSummary = (b: Booking) => {
  const file = b.customsFile;
  if (!file) throw new Error('Booking is missing its customs file');
  const st = standing(file);
  return {
    id: b.id,
    ref: b.ref,
    plate: b.plate,
    company: b.company,
    importer: file.importer,
    broker: file.broker,
    hs: file.hs,
    declarationNo: file.declarationNo,
    ucr: file.ucr,
    releaseStatus: file.releaseStatus,
    releasedAt: file.releasedAt,
    cargoReleased: b.cargoReleased,
    gate: b.gate,
    status: b.status,
    standing: st
  };
};

app.get('/api/customs', auth('supervisor', 'manager'), (req, res) => {
  const status = String(req.query.status ?? '');
  if (status && !['released', 'pending', 'held'].includes(status)) {
    return bad(res, 'invalid_status', 'Status filter must be released, pending or held');
  }
  const q = V.text(String(req.query.q ?? ''), { max: 80 });
  if (q === null) return bad(res, 'invalid_query', 'Search text is too long');
  let rows = store.get().bookings.map(fileSummary);
  if (status) rows = rows.filter((r) => r.releaseStatus === status);
  if (q) {
    const needle = q.toLowerCase();
    rows = rows.filter((r) => [r.ref, r.plate, r.declarationNo, r.ucr, r.importer.ar, r.importer.en, r.company.ar, r.company.en]
      .join(' ').toLowerCase().includes(needle));
  }
  const counts = { all: rows.length, released: 0, pending: 0, held: 0 };
  for (const r of rows) counts[r.releaseStatus] += 1;
  res.setHeader('Cache-Control', 'no-store');
  res.json({ files: rows, count: rows.length, counts });
});

app.get('/api/customs/:ref', auth('supervisor', 'manager'), (req, res) => {
  const b = store.findBooking(V.text(req.params.ref, { max: 20, pattern: /^BK-\d{4,6}$/ }));
  if (!b || !b.customsFile) return res.status(404).json({ error: 'not_found', message: 'No customs file for this booking' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ file: b.customsFile, summary: fileSummary(b), standing: standing(b.customsFile) });
});

app.post('/api/customs/:ref/doc', auth('supervisor', 'manager'), (req, res) => {
  const b = store.findBooking(V.text(req.params.ref, { max: 20, pattern: /^BK-\d{4,6}$/ }));
  if (!b || !b.customsFile) return res.status(404).json({ error: 'not_found', message: 'No customs file for this booking' });
  const key = V.oneOf(prop(req.body, 'key'), DOC_KEYS);
  if (!key) return bad(res, 'invalid_document', 'Unknown document key', { field: 'key' });
  const doc = receiveDoc(b.customsFile, key, actor(req).username);
  if (!doc) return res.status(409).json({ error: 'already_received', message: 'That document is already on file' });
  void recordTrail({ actor: actor(req).username, action: 'customs_document_received', subject: b.ref, detail: { document: key } });
  res.json({ file: b.customsFile, standing: standing(b.customsFile) });
});

app.post('/api/customs/:ref/amend', auth('supervisor', 'manager'), (req, res) => {
  const b = store.findBooking(V.text(req.params.ref, { max: 20, pattern: /^BK-\d{4,6}$/ }));
  if (!b || !b.customsFile) return res.status(404).json({ error: 'not_found', message: 'No customs file for this booking' });
  if (b.customsFile.releaseStatus === 'released') {
    return res.status(409).json({ error: 'file_released', message: 'A released file cannot be amended here' });
  }
  const field = V.text(prop(req.body, 'field'), { max: 40, pattern: /^[a-zA-Z][a-zA-Z0-9_.]{1,39}$/ });
  const value = V.text(prop(req.body, 'value'), { max: 120 });
  const reason = V.text(prop(req.body, 'reason'), { min: 4, max: 200 });
  if (!field || !value || !reason) {
    return bad(res, 'invalid_amendment', 'Field, new value and a reason of at least 4 characters are required');
  }
  const entry = { at: new Date().toISOString(), by: actor(req).username, field, from: String(prop(req.body, 'from') ?? ''), to: value, reason };
  b.customsFile.amendments.unshift(entry);
  void recordTrail({ actor: actor(req).username, action: 'customs_amended', subject: b.ref, detail: { field, to: value, reason } });
  res.json({ file: b.customsFile, standing: standing(b.customsFile) });
});

app.post('/api/customs/:ref/release', auth('supervisor', 'manager'), async (req, res) => {
  const b = store.findBooking(V.text(req.params.ref, { max: 20, pattern: /^BK-\d{4,6}$/ }));
  if (!b || !b.customsFile) return res.status(404).json({ error: 'not_found', message: 'No customs file for this booking' });
  const result = releaseFile(b.customsFile, actor(req).username);
  if (result.error === 'already_released') {
    return res.status(409).json({ error: 'already_released', message: 'This file is already released' });
  }
  if (result.error) {
    return res.status(409).json({
      error: 'file_not_ready',
      message: 'The file still has an open step or a missing document',
      missingDocs: result.missingDocs,
      blocked: result.blocked
    });
  }
  store.updateBooking(b.id, { cargoReleased: true });
  await recordTrail({ actor: actor(req).username, action: 'customs_released', subject: b.ref, detail: { declarationNo: b.customsFile.declarationNo } });
  await store.flushed();
  res.json({ file: b.customsFile, summary: fileSummary(b), standing: standing(b.customsFile) });
});

/* ---------------- SEO surface ---------------- */
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send([
    'User-agent: *',
    'Allow: /$',
    'Allow: /docs',
    'Disallow: /api/',
    'Disallow: /pass/',
    'Disallow: /status/',
    'Disallow: /statement/',
    'Allow: /login',
    'Disallow: /bookings',
    'Disallow: /checkin',
    'Disallow: /dashboard',
    'Disallow: /reports',
    'Disallow: /supervisor',
    'Disallow: /queue',
    'Disallow: /appointments',
    '',
    'Sitemap: ' + publicBase(req) + '/sitemap.xml'
  ].join('\n'));
});

app.get('/lighthouse.json', (req, res) => {
  const file = path.join(__dirname, '..', 'docs', 'lighthouse.json');
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'not_measured', message: 'No Lighthouse run recorded yet' });
  res.setHeader('Cache-Control', 'no-cache');
  res.type('application/json').send(fs.readFileSync(file, 'utf8'));
});

app.get('/sitemap.xml', (req, res) => {
  const base = publicBase(req);
  res.type('application/xml').send(
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    '<url><loc>' + base + '/</loc><changefreq>weekly</changefreq></url>' +
    '<url><loc>' + base + '/docs</loc><changefreq>weekly</changefreq></url>' +
    '</urlset>'
  );
});

/* ---------------- static app with per-route meta ---------------- */
const dist = path.join(__dirname, '..', 'dist');
const shellPath = path.join(dist, 'index.html');
let shell = fs.existsSync(shellPath) ? fs.readFileSync(shellPath, 'utf8') : '<!doctype html><html><body><div id="root"></div></body></html>';

// Inline the stylesheet: one less render-blocking request before first paint.
try {
  const assetsDir = path.join(dist, 'assets');
  const cssName = fs.readdirSync(assetsDir).find((f) => f.endsWith('.css') && !f.startsWith('theme-dark'));
  if (cssName) {
    const css = fs.readFileSync(path.join(assetsDir, cssName), 'utf8');
    shell = shell.replace(/<link rel="stylesheet"[^>]*>/, '<style>' + css + '</style>');
  }
} catch { /* no build yet, keep the shell as is */ }


// Per-route asset + data hints so the browser starts the route chunk and the
// first API call while the entry bundle is still parsing.
const ROUTE_HINTS: Record<string, {chunk: string; api: string[]}> = {
  '/dashboard': { chunk: 'Dashboard', api: ['/api/auth/me'] },
  '/checkin': { chunk: 'CheckIn', api: ['/api/auth/me'] },
  '/bookings': { chunk: 'Bookings', api: ['/api/auth/me'] },
  '/customs': { chunk: 'Customs', api: ['/api/auth/me'] },
  '/import': { chunk: 'Import', api: ['/api/auth/me'] },
  '/map': { chunk: 'Map', api: ['/api/auth/me'] },
  '/audit': { chunk: 'Audit', api: ['/api/auth/me'] },
  '/registry': { chunk: 'Registry', api: ['/api/auth/me'] },
  '/weighbridge': { chunk: 'Weighbridge', api: ['/api/auth/me'] },
  '/users': { chunk: 'Users', api: ['/api/auth/me'] },
  '/exceptions': { chunk: 'Supervisor', api: ['/api/auth/me'] },
  '/reports': { chunk: 'Reports', api: ['/api/auth/me'] },
  '/queue': { chunk: 'Queue', api: ['/api/auth/me'] },
  '/appointments': { chunk: 'Appointments', api: ['/api/auth/me'] }
};

function routeHints(p: string) {
  const hint = ROUTE_HINTS[p];
  if (!hint) return '';
  let out = '';
  try {
    const file = fs.readdirSync(path.join(dist, 'assets')).find((f) => f.startsWith(hint.chunk + '-') && f.endsWith('.js'));
    if (file) out += '<link rel="modulepreload" href="/assets/' + file + '" />';
  } catch { /* no build */ }
  for (const api of hint.api) out += '<link rel="preload" href="' + api + '" as="fetch" crossorigin="use-credentials" />';
  return out;
}

// The painted shell: real markup for the route so the first paint is the page,
// not an empty div waiting for JavaScript.
function bootShell({ title, sub, kpis = 0, cards = 0 }: { title: string; sub: string; kpis?: number; cards?: number }) {
  const kpiMarkup = kpis
    ? '<div class="pg-kpis">' + Array.from({ length: kpis }).map(() =>
        '<div class="pg-kpi"><div class="pg-kpi-label">…</div><div class="pg-kpi-value">—</div></div>').join('') + '</div>'
    : '';
  const cardMarkup = cards
    ? Array.from({ length: cards }).map(() =>
        '<div class="pg-card"><div class="pg-card-body"><div class="pg-skel pg-skel-title"></div><div class="pg-skel pg-skel-row"></div><div class="pg-skel pg-skel-row" style="width:72%"></div></div></div>').join('')
    : '';
  return '<div class="pg-shell"><header class="pg-topbar"><div class="pg-topbar-inner">' +
    '<div class="pg-brand"><img class="pg-mark" src="/icon.svg" alt="" width="36" height="36" />' +
    '<div class="pg-brand-text"><span class="pg-brand-name">بوابة الميناء</span>' +
    '<span class="pg-brand-sub">تسجيل دخول العربيات ومطابقة الحجوزات</span></div></div>' +
    '<nav class="pg-nav" aria-hidden="true"></nav><div class="pg-topbar-side"></div>' +
    '</div></header><main class="pg-main" id="main">' +
    '<div class="pg-page-head"><div><h1 class="pg-page-title">' + esc(title) + '</h1>' +
    '<p class="pg-page-sub">' + esc(sub || '') + '</p></div></div>' +
    kpiMarkup + cardMarkup + '</main></div>';
}

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));

const META: Record<string, {title: string; en: string; desc: string}> = {
  '/': {
    title: 'بوابة الميناء — تسجيل دخول العربيات',
    en: 'Port Gate — truck check-in at the gate',
    desc: 'تسجيل دخول العربيات في البوابة، مطابقة الحجز والحاوية والوزن، تصريح دخول، وعدّاد انتظار بفلوس. Port gate check-in, gate checks, permits and waiting charges.'
  },
  '/docs': {
    title: 'بوابة الميناء — واجهة الرحلات للمكاتب',
    en: 'Port Gate — trips API docs',
    desc: 'واجهة برمجية بترجع رحلات المكتب مع التصاريح ووقت الانتظار والمستحق. Trips API for the shipping office: permits, waiting minutes and amounts.'
  },
  '/login': { title: 'بوابة الميناء — تسجيل الدخول', en: 'Port Gate — sign in', desc: 'تسجيل دخول أمن البوابة والمشرف ومدير التشغيل وشركة الشحن.' },
  '/analytics': { title: 'بوابة الميناء — الإيراد واستخدام البوابات', en: 'Port Gate — revenue and gate utilisation', desc: 'إيراد الوردية من الانتظار ورسوم البوابة، واستخدام كل بوابة مقابل سعتها.' },
  '/book': { title: 'بوابة الميناء — حجز ميعاد على البوابة', en: 'Port Gate — book a gate slot', desc: 'شركة الشحن تحجز ميعاد دخول العربية على البوابة من شبكة المواعيد المتاحة.' },
  '/audit': { title: 'بوابة الميناء — سجل التدقيق', en: 'Port Gate — audit trail', desc: 'سجل تدقيق مربوط بالهاش لكل حركة على الحجز: الفاعل والوقت والقرار.' },
  '/registry': { title: 'بوابة الميناء — سجل العربيات والسواقين', en: 'Port Gate — vehicle and driver registry', desc: 'كل نمرة عربية شافتها البوابة: السواق والشركة وعدد الزيارات والاستثناءات.' },
  '/weighbridge': { title: 'بوابة الميناء — سجل الميزان', en: 'Port Gate — weighbridge log', desc: 'أوزان العربيات والحاويات المسجلة على البوابة، والفرق عن الحجز، وقرار البوابة.' },
  '/users': { title: 'بوابة الميناء — المستخدمين والصلاحيات', en: 'Port Gate — users and roles', desc: 'حسابات الوردية وأدوارها، وصلاحيات كل دور زي ما النظام بيفرضها فعلاً.' }
};

function pageShell({ title, description, robots = 'noindex, nofollow', canonicalPath = '/', base = '', boot = null, lang = 'ar', bootData = null, nonce = '' }: {title: string; description: string; robots?: string; canonicalPath?: string; base?: string; boot?: string | null; lang?: string; bootData?: BootData | null; nonce?: string}) {
  const tags = [
    '<meta name="description" content="' + esc(description) + '" />',
    '<meta name="robots" content="' + robots + '" />',
    '<link rel="canonical" href="' + esc(base + canonicalPath) + '" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Port Gate" />',
    '<meta property="og:title" content="' + esc(title) + '" />',
    '<meta property="og:description" content="' + esc(description) + '" />',
    '<meta property="og:url" content="' + esc(base + canonicalPath) + '" />',
    '<meta property="og:image" content="' + esc(base + '/og.png') + '" />',
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Port Gate — بوابة الميناء" />',
    '<meta property="og:locale" content="ar_EG" />',
    '<meta property="og:locale:alternate" content="en_US" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:title" content="' + esc(title) + '" />',
    '<meta name="twitter:description" content="' + esc(description) + '" />',
    '<meta name="twitter:image" content="' + esc(base + '/og.png') + '" />',
    // The single source of the product's theme colour: manifest.webmanifest and
    // web/public/offline.html carry the same literal because neither is rendered here.
    '<meta name="theme-color" content="#0b3a66" />'
  ].join('\n    ');
  return shell
    .replace(/<html[^>]*>/, '<html lang="' + lang + '" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '">')
    .replace(/<title>[\s\S]*?<\/title>/, '<title>' + esc(title) + '</title>')
    .replace(/<meta name="description"[^>]*>\s*/, '')
    .replace('<!--PG_META-->', tags +
      '<script nonce="' + nonce + '">(function(){try{var t=localStorage.getItem("pg_theme");' +
      'if(t!=="dark"&&t!=="light"){t=(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";}' +
      'document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}catch(e){}})();</script>')
    .replace('<div id="root"></div>', '<div id="root">' + (boot || '') + '</div>')
    .replace('</head>', routeHints(canonicalPath) +
      '<script nonce="' + nonce + '">(function(){' +
      'var done=false;' +
      'function mark(){done=true;try{sessionStorage.removeItem("pg-heal");}catch(e){}}' +
      'window.addEventListener("pg:hydrated",mark);' +
      'window.addEventListener("error",function(e){if(e&&e.target&&e.target.tagName==="SCRIPT")retry();},true);' +
      'function retry(){if(done)return;try{if(sessionStorage.getItem("pg-heal")==="1")return;sessionStorage.setItem("pg-heal","1");}catch(e){}' +
      'var u=location.pathname+location.search;location.replace(u+(u.indexOf("?")<0?"?":"&")+"v="+Date.now());}' +
      'setTimeout(function(){if(!done&&!document.querySelector("#root[data-hydrated]"))retry();},6000);' +
      '})();</script>' +
      (bootData ? '<script nonce="' + nonce + '">window.__BOOT__=' + JSON.stringify(bootData).replace(/</g, '\\u003c') + '</script>' : '') +
      '</head>');
}

const APP_PATHS = new Set(['/', '/login', '/book', '/bookings', '/analytics', '/checkin', '/dashboard', '/reports',
  '/supervisor', '/queue', '/appointments', '/docs', '/statement', '/customs', '/profile', '/import', '/map', '/audit', '/registry', '/weighbridge', '/users']);

app.use(express.static(dist, {
  index: false,
  setHeaders(res, filePath) {
    if (/\/assets\//.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    else if (/\/fonts\//.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    else if (/\/(sw\.js|manifest\.webmanifest|offline\.html)$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
    else res.setHeader('Cache-Control', 'public, max-age=3600');
  }
}));

const NOT_FOUND_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>404 — الصفحة مش موجودة | Page not found</title>
<style>body{font-family:system-ui,sans-serif;background:#f4f6f9;color:#0f2b46;margin:0;display:grid;place-items:center;min-height:100vh}
main{background:#fff;border:1px solid #dde3ea;border-radius:14px;padding:32px 36px;max-width:520px;text-align:center}
h1{margin:0 0 8px;font-size:22px}p{margin:6px 0;color:#5a6b7d;line-height:1.6}
a{display:inline-block;margin-top:14px;color:#1b6fb3;text-decoration:none;font-weight:600}
.dir-en{direction:ltr}</style></head><body><main>
<h1>404 — الصفحة مش موجودة</h1>
<p>الرابط اللي فتحته مش موجود أو اتغيّر.</p>
<p class="dir-en">The page you opened does not exist or has moved.</p>
<a href="/">الرئيسية · Home</a></main></body></html>`;

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  const p = req.path.replace(/\/+$/, '') || '/';

  const queueMatch = p.match(/^\/now\/([A-Za-z0-9_.-]{20,400})$/);
  if (queueMatch) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).type('html').send(pageShell({
      title: 'طابور البوابة — بوابة الميناء',
      description: 'طابور عربيات شركتك على البوابة، من غير تسجيل دخول.',
      canonicalPath: p,
      base: publicBase(req),
      nonce: res.locals.cspNonce || ''
    }));
  }

  const tokenMatch = p.match(/^\/(pass|status)\/([A-Za-z0-9_.-]{20,400})$/);
  if (tokenMatch) {
    const b = bookingFromToken(tokenMatch[2]);
    const title = tokenMatch[1] === 'pass' ? 'تصريح دخول العربية — بوابة الميناء' : 'حالة الشحنة — بوابة الميناء';
    const description = b
      ? 'الحجز ' + b.ref + ' — ' + b.company.ar + '. صفحة خاصة بالرابط، مش للفهرسة.'
      : 'صفحة خاصة بالرابط، مش للفهرسة.';
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).type('html').send(pageShell({ title, description, canonicalPath: p, base: publicBase(req), nonce: res.locals.cspNonce || '' }));
  }

  if (p === '/statement' || /^\/statement\/[^/]+$/.test(p)) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    return res.type('html').send(pageShell({ title: 'بيان انتظار — بوابة الميناء', description: 'بيان انتظار خاص بالوردية.', canonicalPath: '/statement', base: publicBase(req), nonce: res.locals.cspNonce || '' }));
  }

  if (APP_PATHS.has(p)) {
    const m = META[p] ?? META['/'];
    if (!m) return next();
    const shells: Record<string, () => string> = {
      '/dashboard': () => bootShell({ title: 'لوحة التشغيل', sub: 'أرقام الوردية من نفس الحجوزات', kpis: 6, cards: 2 }),
      '/checkin': () => bootShell({ title: 'تسجيل وصول', sub: 'اختار عربية من الحجوزات اللي لسه مستنية', cards: 2 }),
      '/bookings': () => bootShell({ title: 'حجوزات اليوم', sub: 'مطابقة الحجز والنمرة والحاوية', cards: 1 }),
      '/customs': () => bootShell({ title: 'الملفات الجمركية', sub: 'الموقف الحالي والناقص لكل شحنة', cards: 2 })
    };
    let boot = shells[p]?.() ?? bootShell({ title: m.title, sub: '', cards: 1 });
    let bootData: BootData | null = null;
    const langMatch = /(?:^|;\s*)pg_lang=(ar|en)/.exec(req.headers.cookie || '');
    const lang = langMatch?.[1] === 'en' ? 'en' : 'ar';
    const session = currentSession(req);
    if (renderShell && !session && (p === '/login' || p === '/')) {
      // Paint the real sign-in card in the first byte instead of a skeleton:
      // the client hydrates the same markup, so first paint is the form.
      bootData = { lang, route: 'login', user: null, pending: 0 };
      try { boot = renderShell(bootData); } catch { bootData = null; }
    }
    // The dashboard is not server-rendered: its payload carries values computed
    // from the clock at render time, so the client's first render could not
    // match the server markup and React threw a hydration mismatch on every
    // visit. The sign-in screen stays server-rendered because it is static.
    res.setHeader('X-Robots-Tag', p === '/docs' || p === '/login' ? 'index, follow' : 'noindex, nofollow');
    return res.type('html').send(pageShell({
      title: m.title,
      description: m.desc,
      robots: p === '/docs' || p === '/' || p === '/login' ? 'index, follow' : 'noindex, nofollow',
      canonicalPath: p,
      base: publicBase(req),
      boot,
      lang: bootData ? bootData.lang : (/pg_lang=en/.test(req.headers.cookie || '') ? 'en' : 'ar'),
      bootData,
      nonce: res.locals.cspNonce || ''
    }));
  }

  res.status(404).type('html').send(NOT_FOUND_HTML);
});

/* ---------------- API 404 + error handler ---------------- */
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'unknown_endpoint', message: 'No such API endpoint' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (prop(err, 'type') === 'entity.too.large') {
    return res.status(413).json({ error: 'payload_too_large', message: 'Request body is too large' });
  }
  if (err instanceof SyntaxError) {
    return res.status(400).json({ error: 'invalid_json', message: 'Request body is not valid JSON' });
  }
  console.error('unhandled', err instanceof Error ? err.message : 'Unknown error');
  res.status(500).json({ error: 'server_error', message: 'Something went wrong on our side' });
});

export default app;

if (!process.env.VERCEL) {
  void store.hydrate().then(() => app.listen(PORT, () => console.log('port gate demo on http://localhost:' + PORT)));
}
