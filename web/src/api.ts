import { parseNotifications, parseRegistry, parseUsers, parseWeighbridge } from './api-directory';
import { type Decoder } from './parse';

export type Lang = 'ar' | 'en';
export type Bi = { ar: string; en: string };

export type Check = {
  key: 'plate' | 'container' | 'seal' | 'weight' | 'window' | 'driverId';
  ok: boolean;
  expected: string | number;
  actual: string | number | null;
  diffKg?: number | null;
  diffPct?: number | null;
  lateMin?: number;
};

export type Checkin = {
  id: string;
  bookingId: string;
  plate: string;
  container: string;
  driverId?: string;
  weightKg: number | null;
  at: string;
  checks: Check[];
  raisedBy?: string;
  raisedAt?: string;
  verdict: 'ok' | 'mismatch';
  reason: string | null;
  permitNo: string | null;
  permitAt: string | null;
  decision: 'auto' | 'approved' | 'rejected' | null;
  decisionNote: string | null;
  decidedAt: string | null;
  decidedBy?: string;
};

export type Attachment = {
  id: string;
  bookingId: string;
  stage: 'document' | 'evidence';
  filename: string;
  mimeType: string;
  size: number;
  uploadedBy: string;
  uploadedAt: string;
};

export type Waiting = { minutes: number; billableMinutes: number; hours: number; rate: number; amount: number };

export type Trip = {
  ref: string; plate: string; container: string; company: Bi; cargo: Bi; driver: Bi;
  gate: string; dock?: string; status: string; appointmentWindow: { from: string; to: string };
  expectedArrival: string; cargoReleased: boolean; permitNo: string | null; reason: string | null;
  waiting: Waiting;
  timeline: { at: string; key: string; reason?: string; by?: string; note?: string; permitNo?: string }[];
};

export type Statement = Pick<Waiting, 'minutes' | 'billableMinutes' | 'rate' | 'amount'> & {
  graceMinutes: number; arrivalAt: string; permitAt: string; permitNo: string;
  issuedAt: string;
};

export type StatementTrip = Pick<Trip, 'ref' | 'company' | 'plate' | 'container' | 'gate'>;

export type Appointment = {
  id: string; ref: string; plate: string; company: Bi; cargo: Bi; gate: string; dock?: string; status: string;
  cargoReleased: boolean; appointmentWindow: { from: string; to: string }; expectedArrival: string;
};

export type QueueGate = {
  gate: string;
  waiting: number;
  avgWaitMin: number;
  current: { ref: string; plate: string; company: Bi; driver: Bi; reason: string | null; standingMin: number } | null;
  trucks: { ref: string; plate: string; company: Bi; status: string; waitMin: number }[];
};

export type Dashboard = {
  expectedToday: number;
  enteredToday: number;
  waiting: number;
  exceptionsPending: number;
  rejectedToday: number;
  exceptionsTotal: number;
  avgPermitMinutes: number;
  avgArrivalToPermitMinutes: number;
  topReason: string | null;
  reasonRows: { reason: string; count: number; share: number }[];
  companies: { name: Bi; bookings: number; late: number; avgDelayMin: number }[];
  hourly: { hour: number; expected: number; entered: number }[];
  generatedAt: string;
};

export type Profile = {
  username: string;
  email?: string;
  role: string;
  name: { ar: string; en: string };
  phone: string;
  lang: 'ar' | 'en';
  avatar: string | null;
  shift: string | null;
  gate: string | null;
  graceMinutes: number | null;
  hourlyRate: number | null;
  notify: Record<string, boolean>;
};

export type Booking = {
  id: string;
  ref: string;
  plate: string;
  driver: Bi;
  phone: string;
  company: Bi;
  container: string;
  cargo: Bi;
  expectedWeightKg: number;
  expectedArrival: string;
  gate: string;
  status: 'expected' | 'checked_in' | 'permitted' | 'exception' | 'rejected';
  checkin: Checkin | null;
  attachments: Attachment[];
  waiting: Waiting;
  appointmentWindow: { from: string; to: string };
  driverId: string;
  cargoReleased: boolean;
  hourlyRate: number;
  shippingLine?: Bi;
  sealNo?: string;
  blNo?: string;
  dock?: string;
  truckType?: Bi;
  priority?: 'normal' | 'priority';
  passUrl: string;
  statusUrl: string;
  statementUrl?: string;
  customs?: BookingCustoms | null;
  timeline?: { at: string; key: string; reason?: string; by?: string; note?: string; permitNo?: string }[];
};

export type BookingsPage = {
  bookings: Booking[];
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: Record<string, number>;
};

export type AuditEntry = {
  seq: number;
  at: string;
  actor: string;
  action: string;
  subject: string;
  detail: Record<string, unknown> | null;
  prevHash: string;
  hash: string;
};

export type AuditChain = { ok: boolean; count: number; brokenAt: number | null; head: string };


export type CustomsStep = { key: string; state: 'done' | 'active' | 'blocked' | 'pending'; at: string | null; note?: string | null; by?: string };
export type CustomsDoc = { key: string; received: boolean; receivedAt: string | null; receivedBy?: string };
export type CustomsAmendment = { at: string; by: string; field: string; from: string; to: string; reason: string };
export type CustomsRejection = { at: string; by: string; reason: string; note: string; resolvedAt: string | null };

export type CustomsFile = {
  declarationNo: string;
  ucr: string;
  importer: Bi;
  broker: Bi;
  hs: { code: string; ar: string; en: string };
  releaseStatus: 'released' | 'pending' | 'held';
  releasedAt: string | null;
  steps: CustomsStep[];
  documents: CustomsDoc[];
  amendments: CustomsAmendment[];
  rejections: CustomsRejection[];
};

export type CustomsStanding = { current: string; blocked: string | null; missingDocs: string[]; canRelease: boolean; released: boolean };

export type CustomsSummary = {
  id: string; ref: string; plate: string; company: Bi; importer: Bi; broker: Bi;
  hs: { code: string; ar: string; en: string };
  declarationNo: string; ucr: string;
  releaseStatus: 'released' | 'pending' | 'held'; releasedAt: string | null;
  cargoReleased: boolean; gate: string; status: string; standing: CustomsStanding;
};

export type CustomsDetail = { file: CustomsFile; summary: CustomsSummary; standing: CustomsStanding };

export type BookingCustoms = {
  status: 'released' | 'pending' | 'held';
  declarationNo: string;
  current: string;
  blocked: string | null;
  missingDocs: string[];
  canRelease: boolean;
  releasedAt: string | null;
  importer: Bi;
  broker: Bi;
  rejection: { reason: string; note: string; at: string } | null;
  steps: { key: string; state: 'done' | 'active' | 'blocked' | 'pending' }[];
};

export type User = { username: string; email?: string; role: 'guard' | 'supervisor' | 'manager' | 'carrier'; name: Bi; company?: Bi | null };

type ErrorDetail = { retryAfter?: number; field?: string; filename?: string; missing?: string[] };

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly detail: ErrorDetail = {}) {
    super(message);
  }
  get retryAfter() { return this.detail.retryAfter; }
  get field() { return this.detail.field; }
  get filename() { return this.detail.filename; }
  get missing() { return this.detail.missing; }
}

export function parseApiError(status: number, value: unknown, fallbackCode = 'request_failed', fallbackMessage = 'Request failed'): ApiError {
  const body = typeof value === 'object' && value !== null ? value : {};
  const code = 'error' in body && typeof body.error === 'string' && body.error ? body.error : fallbackCode;
  const msg = 'message' in body && typeof body.message === 'string' && body.message ? body.message : fallbackMessage;
  const retryAfter = 'retryAfter' in body && typeof body.retryAfter === 'number' && Number.isFinite(body.retryAfter) && body.retryAfter >= 0
    ? body.retryAfter : undefined;
  const field = 'field' in body && typeof body.field === 'string' ? body.field : undefined;
  const filename = 'filename' in body && typeof body.filename === 'string' ? body.filename : undefined;
  const missing = 'missing' in body && Array.isArray(body.missing) && body.missing.every((item: unknown): item is string => typeof item === 'string')
    ? body.missing.filter((item: unknown): item is string => typeof item === 'string') : undefined;
  return new ApiError(status, code, msg, { retryAfter, field, filename, missing });
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...init
  });
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    throw parseApiError(res.status, body);
  }
  return res.json() as Promise<T>;
}

async function checked<T>(path: string, decode: Decoder<T>, init?: RequestInit): Promise<T> {
  const body: unknown = await req<unknown>(path, init);
  try { return decode(body); }
  catch { throw new ApiError(502, 'invalid_response', 'The server returned a response this screen could not read.'); }
}

const qs = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') search.set(k, String(v));
  const s = search.toString();
  return s ? '?' + s : '';
};


/* ---------- spreadsheet import ---------- */
export type ImportVerdict = 'ok' | 'warn' | 'error';

export type ImportIssue = { code: string; value?: string | number };

export type ImportRow = {
  rowNo: number;
  status: ImportVerdict;
  errors: ImportIssue[];
  notes: ImportIssue[];
  data: {
    ref: string; plate: string; container: string; company: string; driver: string;
    driverPhone: string; weightKg: number | null; arrival: string | null; gate: string; cargo: string;
  };
};

export type ImportPreview = {
  ok: boolean;
  unknown: { index: number; header: string }[];
  columns: Record<string, number>;
  summary: { ok: number; warn: number; error: number };
  rows: ImportRow[];
};

export type ImportFile = { headers: string[]; rows: string[][] };


export type PublicQueue = {
  company: Bi;
  gates: { gate: string; waiting: number; trucks: { ref: string; plate: string; status: string; waitMin: number; windowTo: string; late: boolean; position: number }[] }[];
  total: number;
  generatedAt: string;
};

export type Analytics = {
  date: string; currency: string; gateFee: number; capacity: number;
  expected: number; entered: number; utilisation: number;
  revenue: { total: number; waiting: number; fees: number; perTruck: number };
  hours: { hour: number; entered: number; expected: number; waiting: number; fees: number; revenue: number; capacity: number }[];
  gates: { gate: string; capacity: number; booked: number; entered: number; utilisation: number; avgWaitMin: number; turnaroundMin: number; waiting: number; fees: number; revenue: number }[];
  companies: { name: Bi; trucks: number; entered: number; revenue: number }[];
  generatedAt: string;
};

export type Escalation = {
  id: string; bookingId: string; ref: string; plate: string; company: Bi; gate: string;
  windowTo: string; lateMin: number; level: number; firstAt: string; at: string;
};

export type ServiceState = { booked: number; capacity: number; available: number; state: 'open' | 'full' | 'past' };

export type GateSlot = {
  gate: string; from: string; to: string; hour: number; minute: number;
  capacity: number; booked: number; available: number; state: 'open' | 'full' | 'past';
  services: Record<string, ServiceState>;
};

export type SlotsDay = {
  date: string; dates: string[];
  gates: { gate: string; slots: GateSlot[]; open: number; capacity: number; services: { key: string; capacity: number; open: number }[] }[];
  slotMinutes: number; capacity: number; openFrom: number; openTo: number;
  services: { key: string; ar: string; en: string }[];
  cargo: { key: string; ar: string; en: string }[];
  generatedAt: string;
};

export type CarrierBookingInput = {
  date: string; gate: string; from: string;
  plate: string; container: string; driverName: string; driverId: string; driverPhone: string;
  weightKg: number; cargo: string; service: string;
};

export const api = {
  me: () => req<{ user: User | null }>('/api/auth/me'),
  notifications: () => checked('/api/notifications', parseNotifications),
  notificationRead: (id: string) => req<{ ok: boolean }>('/api/notifications/' + encodeURIComponent(id) + '/read', { method: 'POST' }),
  notificationsReadAll: () => req<{ marked: number }>('/api/notifications/read-all', { method: 'POST' }),
  profile: () => req<{ profile: Profile }>('/api/profile'),
  saveProfile: (patch: Record<string, unknown>) =>
    req<{ profile: Profile }>('/api/profile', { method: 'PUT', body: JSON.stringify(patch) }),
  changePassword: (current: string, next: string) =>
    req<{ ok: boolean }>('/api/profile/password', { method: 'POST', body: JSON.stringify({ current, next }) }),
  login: (email: string, password: string) =>
    req<{ user: User; sessionTtlMinutes: number }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => req<{ ok: true }>('/api/auth/logout', { method: 'POST' }),
  importPreview: (file: ImportFile) =>
    req<ImportPreview>('/api/bookings/import/preview', { method: 'POST', body: JSON.stringify(file) }),
  importCommit: (file: ImportFile) =>
    req<{ ok: boolean; created: string[]; skipped: number }>('/api/bookings/import/commit', { method: 'POST', body: JSON.stringify(file) }),
  suggest: () => req<{ plates: string[]; containers: string[]; drivers: string[] }>('/api/bookings/suggest'),
  bookings: (params: { q?: string; status?: string; page?: number; pageSize?: number } = {}) =>
    req<BookingsPage>('/api/bookings' + qs(params)),
  booking: (id: string) => req<{ booking: Booking }>('/api/bookings/' + id),
  preview: (id: string, body: { plate: string; container: string; driverId: string; weightKg: string; sealNo?: string }) =>
    req<{ checks: Check[]; failed: string[]; verdict: 'ok' | 'mismatch'; suggestedReason: string | null }>(
      '/api/bookings/' + id + '/preview', { method: 'POST', body: JSON.stringify(body) }),
  checkin: (id: string, body: { plate: string; container: string; driverId: string; weightKg: string; sealNo?: string }) =>
    req<{ checkin: Checkin; checks: Check[]; verdict: 'ok' | 'mismatch' }>(
      '/api/bookings/' + id + '/checkin', { method: 'POST', body: JSON.stringify(body) }),
  permit: (checkinId: string) =>
    req<{ checkin: Checkin; booking: Booking; waiting: Waiting }>('/api/checkins/' + checkinId + '/permit', { method: 'POST' }),
  escalate: (checkinId: string, reason: string) =>
    req<{ checkin: Checkin }>('/api/checkins/' + checkinId + '/escalate', { method: 'POST', body: JSON.stringify({ reason }) }),
  exceptions: () => req<{ exceptions: Booking[]; count: number }>('/api/exceptions'),
  decide: (bookingId: string, decision: 'approve' | 'reject', note: string) =>
    req<{ booking: Booking }>('/api/exceptions/' + bookingId + '/decision', { method: 'POST', body: JSON.stringify({ decision, note }) }),
  audit: (limit = 40) => req<{ entries: AuditEntry[]; chain: AuditChain }>('/api/audit' + qs({ limit })),
  registry: () => checked('/api/registry', parseRegistry),
  weighbridge: () => checked('/api/weighbridge', parseWeighbridge),
  users: () => checked('/api/users', parseUsers),
  dashboard: () => req<Dashboard>('/api/dashboard'),
  queue: () => req<{ gates: QueueGate[]; totalWaiting: number; generatedAt: string }>('/api/queue'),
  publicTrip: (token: string) => req<{ trip: Trip; expiresInDays: number }>('/api/public/trip/' + encodeURIComponent(token)),
  statement: (ref: string) => req<{ trip: StatementTrip; statement: Statement }>('/api/trips/' + ref + '/statement'),
  publicStatement: (token: string) => req<{ trip: StatementTrip; statement: Statement }>('/api/public/statement/' + encodeURIComponent(token)),
  appointments: () => req<{ appointments: Appointment[]; count: number }>('/api/appointments'),
  reserveWindow: (id: string, from: string) =>
    req<{ ok: true; booking: Booking }>('/api/appointments/' + id + '/window', { method: 'POST', body: JSON.stringify({ from }) }),
  docsConfig: () => req<{ apiKey: string; baseUrl: string; tokenTtlDays: number }>('/api/docs/config'),
  customs: (params: { status?: string; q?: string } = {}) =>
    req<{ files: CustomsSummary[]; count: number; counts: Record<string, number> }>('/api/customs' + qs(params)),
  customsFile: (ref: string) => req<CustomsDetail>('/api/customs/' + ref),
  receiveDoc: (ref: string, key: string) =>
    req<{ file: CustomsFile; standing: CustomsStanding }>('/api/customs/' + ref + '/doc', { method: 'POST', body: JSON.stringify({ key }) }),
  releaseCustoms: (ref: string) =>
    req<{ file: CustomsFile; summary: CustomsSummary; standing: CustomsStanding }>('/api/customs/' + ref + '/release', { method: 'POST' }),
  amendCustoms: (ref: string, body: { field: string; value: string; reason: string; from?: string }) =>
    req<{ file: CustomsFile; standing: CustomsStanding }>('/api/customs/' + ref + '/amend', { method: 'POST', body: JSON.stringify(body) }),
  uploadAvatar: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/profile/avatar', { method: 'POST', body: fd, credentials: 'include' });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) throw parseApiError(res.status, body, 'upload_failed', 'Upload failed');
    return body as { profile: Profile };
  },
  upload: async (bookingId: string, files: File[], stage: 'document' | 'evidence') => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    fd.append('stage', stage);
    const res = await fetch('/api/bookings/' + bookingId + '/attachments', {
      method: 'POST', body: fd, credentials: 'include'
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      throw parseApiError(res.status, body, 'upload_failed', 'Upload failed');
    }
    return body as { attachments: Attachment[]; booking: Booking };
  },
  removeAttachment: (id: string) => req<{ ok: true }>('/api/attachments/' + id, { method: 'DELETE' }),
  resetDemo: () => req<{ ok: boolean; at: string; bookings: number }>('/api/demo/reset', { method: 'POST' }),
  queueLink: () => req<{ company: Bi; url: string; expiresInDays: number }>('/api/queue/link'),
  publicQueue: (token: string) => req<PublicQueue>('/api/public/queue/' + encodeURIComponent(token)),
  escalations: () => req<{ escalations: Escalation[]; graceMin: number; criticalMin: number }>('/api/escalations'),
  ackEscalation: (ref: string, note = '') =>
    req<{ escalation: Escalation }>('/api/escalations/' + encodeURIComponent(ref) + '/ack', { method: 'POST', body: JSON.stringify({ note }) }),
  analytics: (date?: string) => req<Analytics>('/api/analytics' + qs({ date })),
  carrierSlots: (date?: string) => req<SlotsDay>('/api/carrier/slots' + qs({ date })),
  carrierBookings: () => req<{ bookings: Booking[]; company: Bi; count: number; today: string }>('/api/carrier/bookings'),
  carrierBook: (body: CarrierBookingInput) =>
    req<{ booking: Booking }>('/api/carrier/book', { method: 'POST', body: JSON.stringify(body) }),
  reports: () => req<{
    expectedToday: number; enteredToday: number; waiting: number; exceptionsPending: number; rejectedToday: number;
    avgCheckinMinutes: number; topReason: string | null;
    reasonRows: { reason: string; count: number }[];
    byHour: { hour: number; entered: number; expected: number }[];
    generatedAt: string;
  }>('/api/reports')
};
