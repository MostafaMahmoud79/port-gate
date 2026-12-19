// What the screens read and the calls they make. One place owns the shapes, so
// a field renamed on the server breaks the build here instead of a screen later.

export type Lang = 'ar' | 'en';
export type Bi = { ar: string; en: string };
export type Role = 'manager' | 'supervisor' | 'clerk' | 'accountant';
export type ContainerStatus = 'on_quay' | 'in_yard' | 'pending' | 'delivered';
export type MoveKind = 'discharge' | 'gate_in' | 'yard_move' | 'gate_out';
export type PayBasis = 'day' | 'move' | 'salary';
export type ServiceKind = 'pilotage' | 'towage' | 'mooring' | 'lashing' | 'other';
export type VesselStatus = 'expected' | 'alongside' | 'working' | 'completed';

export type User = { username: string; role: Role; name: Bi; title?: Bi };

export type YardPosition = { block: string; row: number; tier: number };

export type FileRecord = {
  id: string;
  kind: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  at: string;
  uploadedBy: string;
  note: string | null;
};

export type PlanSuggestion = {
  containerId: string; number: string; size: 20 | 40; dg: boolean;
  condition: 'good' | 'damaged'; line: Bi; customer: Bi;
  position: { block: string; row: number; tier: number };
  reasons: string[];
};

export type Plan = {
  occupancy: Array<{ block: string; used: number; capacity: number; forty: number; dg: number }>;
  suggestions: PlanSuggestion[];
  waiting: number;
};

export type PortalParty = {
  key: string; nameAr: string; nameEn: string; kind: 'customer' | 'line';
  containers: number; due: number; inYard: number;
};

export type PortalAccount = {
  account: { key: string; kind: 'customer' | 'line'; nameAr: string; nameEn: string };
  containers: Array<{
    id: string; number: string; status: ContainerStatus; size: 20 | 40; isoType: string;
    dischargedAt: string; days: number; due: number; currency: 'USD' | 'EGP';
    freeDays: number; condition: 'good' | 'damaged'; position: YardPosition | null;
  }>;
  invoices: MoneyInvoice[];
  totals: { containers: number; due: number; billed: number; outstanding: number; currency: 'USD' | 'EGP' };
};

export type RepairStatus = 'surveyed' | 'approved' | 'repaired' | 'invoiced' | 'rejected';
export type Repair = {
  id: string;
  containerId: string;
  containerNumber: string;
  damageCode: string;
  surveyedBy: string | null;
  surveyedByName: string | null;
  surveyedAt: string;
  estimate: number;
  approvedBy: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  workshop: string | null;
  repairCost: number;
  chargeAmount: number;
  currency: 'USD' | 'EGP';
  status: RepairStatus;
  invoiceId: string | null;
  note: string | null;
};

export type ContainerSummary = {
  id: string;
  number: string;
  size: 20 | 40;
  trade: 'import' | 'export' | 'transshipment';
  isoType: string;
  line: Bi;
  customer: Bi;
  status: ContainerStatus;
  position: YardPosition | null;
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

export type MoveOut = {
  id: string;
  kind: MoveKind;
  at: string;
  staffId: string;
  staffName: Bi;
  position: string;
  docNo: string | null;
  note: string | null;
  signatureName: string | null;
};

export type PhotoOut = { id: string; filename: string; mimeType: string; size: number; at: string; by: string };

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

export type ContainerDetail = ContainerSummary & {
  blNo: string;
  acid: string | null;
  sealNo: string;
  grossKg: number;
  damageNote: string | null;
  releasedTo: string | null;
  invoiceNo: string | null;
  photos: PhotoOut[];
  moves: MoveOut[];
  charge: Charge;
  invoice: Invoice;
  tariff: Tariff;
};

export type ContainersPage = {
  containers: ContainerSummary[];
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: Record<string, number>;
};

export type VesselServiceOut = {
  id: string;
  kind: ServiceKind;
  provider: Bi;
  staffId: string | null;
  qty: number;
  unitPrice: number;
  currency: 'USD' | 'EGP';
  at: string;
  note: string | null;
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
  imo: string;
  mmsi: string;
  callSign: string;
  flag: Bi;
  flagCode: string;
  originCountry: Bi;
  type: Bi;
  gt: number;
  dwt: number;
  owner: Bi;
  operator: Bi;
  origin: Bi;
  lastPort: Bi;
  nextPort: Bi;
  draftM: number;
  headingDeg: number;
  distanceNm: number;
  speedKn: number;
  simulated: boolean;
  containers: number;
  inYard: number;
  breakdown: {
    bySize: { size: number; count: number }[];
    byTrade: { trade: 'import' | 'export' | 'transshipment'; count: number }[];
    byStatus: { status: ContainerStatus; count: number }[];
    dg: number;
    reefer: number;
    damaged: number;
    movesPlanned: number;
    movesDone: number;
  };
  destCountry: Bi;
  transitCountries: string[];
  cargo: {
    currency: 'USD';
    total: { count: number; tonnes: number; value: number };
    byTrade: { trade: 'import' | 'export' | 'transshipment'; count: number; tonnes: number; value: number; waiting: number }[];
    bySizeClass: { sizeClass: string; count: number; value: number; tonnes: number }[];
    byCommodity: { commodity: string; count: number; tonnes: number; value: number }[];
  };
  boxList: { id: string; number: string; size: number; trade: string; status: ContainerStatus; position: YardPosition | null; dg: boolean; condition: string }[];
  services: VesselServiceOut[];
  invoice: Invoice;
  generatedAt: string;
};

export type StaffOut = {
  id: string;
  name: Bi;
  position: string;
  shift: 'morning' | 'evening' | 'night';
  payBasis: PayBasis;
  rate: number;
  phone: string;
  active: boolean;
  movesToday: number;
  lastMoveAt: string | null;
  payToday: number;
};

export type PositionOut = { key: string; ar: string; en: string; group: 'vessel' | 'yard' | 'office'; caps: string[] };

export type Dashboard = {
  containers: { total: number; onQuay: number; inYard: number; pending: number; delivered: number };
  yard: { capacityTeu: number; usedTeu: number; blocks: { block: string; slots: number; used: number; teu: number; capacityTeu: number; percent: number }[] };
  money: { currency: 'USD' | 'EGP'; accruingToday: number; accruedTotal: number; invoiced: number; averagePerBox: number };
  alerts: { freeEnding: number; overdue: number };
  vessels: { alongside: number; expected: number; completed: number };
  today: { moves: number; gateOuts: number; byPosition: { position: string; moves: number }[] };
  expiring: ContainerSummary[];
  topCustomers: { name: Bi; containers: number; amount: number }[];
  month: { revenue: number; boxes: number; delivered: number };
  warehouses: { count: number; capacity: number; used: number; free: number; percent: number };
  trend: { date: string; moves: number; gateOuts: number; revenue: number }[];
  generatedAt: string;
};

export type WarehouseRow = {
  id: string;
  name: Bi;
  zone: Bi;
  areaM2: number;
  capacityM3: number;
  manager: { id: string; name: Bi; position: string } | null;
  used: number;
  free: number;
  percent: number;
  items: number;
};

export type WarehouseItem = { id: string; description: Bi; qty: number; unit: Bi; volumeM3: number; customer: Bi; inAt: string };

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

export type WarehouseDetail = { warehouse: WarehouseRow; contents: WarehouseItem[]; moves: WarehouseMove[] };

export type MapVessel = { id: string; name: string; voyage: string; status: VesselStatus; agent: Bi };
export type MapInbound = {
  id: string; name: string; voyage: string; status: VesselStatus;
  headingDeg: number; distanceNm: number; speedKn: number; eta: string;
  origin: Bi; lastPort: Bi; flag: Bi; flagCode: string; originCountry: Bi;
  imo: string; simulated: boolean; berth: string;
};
export type MapBlock = {
  block: string;
  slots: number;
  used: number;
  percent: number;
  containers: { id: string; number: string; size: 20 | 40; row: number; tier: number; dg: boolean; damaged: boolean; daysLeft: number }[];
};
export type MapTruck = { id: string; lane: number; progress: number; kind: MoveKind; at: string; containerId: string; number: string; staffName: Bi };
export type YardMap = {
  berths: { berth: string; vessel: MapVessel | null }[];
  inbound: MapInbound[];
  blocks: MapBlock[];
  lanes: MapTruck[];
  quay: { cranes: number };
  generatedAt: string;
};

export type Reports = {
  idle: ContainerSummary[];
  overdue: ContainerSummary[];
  occupancy: { block: string; slots: number; used: number; teu: number; capacityTeu: number; percent: number }[];
  productivity: { staffId: string; name: Bi; position: string; payBasis: PayBasis; rate: number; moves: number; pay: number }[];
  warehouses: { id: string; name: Bi; zone: Bi; capacity: number; used: number; free: number; percent: number }[];
  totals: { moves: number; gateOuts: number; accrued: number; currency: 'USD' | 'EGP' };
  generatedAt: string;
};

export type NotificationItem = {
  id: string;
  lead: string;
  kind: 'container_in' | 'container_out' | 'storage' | 'vessel' | 'document';
  at: string;
  title: Bi;
  body: string;
  href: string;
};

export type AlertKind =
  | 'free_days_ending' | 'overdue' | 'damaged' | 'dg'
  | 'repair_waiting' | 'repair_unbilled' | 'invoice_overdue' | 'shift_open';

export type Alert = {
  id: string;
  kind: AlertKind;
  containerId?: string;
  number: string;
  daysLeft: number;
  amount: number;
  currency: 'USD' | 'EGP';
  detail?: string | null;
  target?: { kind: 'container' | 'invoice' | 'repair' | 'shift'; id: string };
};

export type AuditEntry = {
  seq: number;
  at: string;
  actor: string;
  actorName: { ar: string; en: string } | null;
  action: string;
  subject: string;
  detail: Record<string, unknown> | null;
  prevHash: string;
  hash: string;
};

export type AuditChain = { ok: boolean; count: number; brokenAt: number | null; head: string };

export type Profile = {
  username: string;
  role: Role;
  name: Bi;
  title: Bi;
  phone: string;
  lang: Lang;
  notify: boolean;
};

export type PublicCard = {
  number: string;
  size: 20 | 40;
  isoType: string;
  line: Bi;
  customer: Bi;
  status: ContainerStatus;
  position: YardPosition | null;
  dg: boolean;
  oog: boolean;
  condition: 'good' | 'damaged';
  dischargedAt: string;
  gateOutAt: string | null;
  vessel: { id: string; name: string } | null;
  days: number;
  freeDays: number;
  daysLeft: number;
  amount: number;
  currency: 'USD' | 'EGP';
};

export type ManifestPreview = {
  columns: Record<string, number>;
  rows: { rowNo: number; status: 'ok' | 'error'; errors: string[]; data: { number: string; size: 20 | 40; isoType: string; line: string; blNo: string; customer: string; dg: boolean; oog: boolean; grossKg: number; sealNo: string } }[];
  unknownColumns: string[];
  summary: { ok: number; error: number };
};

export type ImportFile = { headers: string[]; rows: string[][] };

type ErrorDetail = { retryAfter?: number; field?: string; cap?: string; maxFiles?: number };

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly detail: ErrorDetail = {}) {
    super(message);
  }
  get field() { return this.detail.field; }
  get retryAfter() { return this.detail.retryAfter; }
}

function parseError(status: number, value: unknown): ApiError {
  const body = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
  const code = typeof body.error === 'string' ? body.error : 'request_failed';
  const message = typeof body.message === 'string' ? body.message : 'Request failed';
  const detail: ErrorDetail = {};
  if (typeof body.retryAfter === 'number') detail.retryAfter = body.retryAfter;
  if (typeof body.field === 'string') detail.field = body.field;
  if (typeof body.cap === 'string') detail.cap = body.cap;
  if (typeof body.maxFiles === 'number') detail.maxFiles = body.maxFiles;
  return new ApiError(status, code, message, detail);
}

async function req(path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...init
  });
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    throw parseError(res.status, body);
  }
  return res.json().catch(() => null);
}

const get = <T>(path: string): Promise<T> => req(path).then((body) => body as T);
const send = <T>(path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> =>
  req(path, { method, body: body === undefined ? undefined : JSON.stringify(body) }).then((value) => value as T);

const qs = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') search.set(k, String(v));
  const s = search.toString();
  return s ? '?' + s : '';
};

export type MoneyInvoice = {
  id: string;
  no: string;
  kind: 'container' | 'vessel';
  containerId: string | null;
  customerId: string | null;
  currency: 'USD' | 'EGP';
  total: number;
  issuedAt: string;
  issuedBy: string;
  status: 'draft' | 'issued' | 'part_paid' | 'paid' | 'void';
  dueAt: string | null;
  note: string | null;
  paid: number;
  balance: number;
  lines: Array<{ labelAr: string; labelEn: string; date: string; qty: number; rate: number; amount: number }>;
};

export type MoneyPayment = {
  id: string;
  receiptNo: string;
  invoiceId: string;
  amount: number;
  currency: 'USD' | 'EGP';
  method: 'cash' | 'bank' | 'cheque';
  reference: string | null;
  receivedBy: string;
  receivedByName: string;
  at: string;
  note: string | null;
};

export type MoneyTotals = { billed: number; collected: number; outstanding: number };

export type Expense = {
  id: string;
  category: 'labour' | 'fuel' | 'maintenance' | 'utilities' | 'equipment_hire' | 'other';
  description: string;
  amount: number;
  currency: 'USD' | 'EGP';
  paidBy: string;
  paidByName: string;
  at: string;
};

export type CashDay = { cashIn: number; cashOut: number; net: number; payments: number; expenses: number; currency: 'USD' | 'EGP' };

export type Shift = {
  id: string;
  openedAt: string;
  closedAt: string | null;
  cashier: string;
  cashierName: string;
  float: number;
  currency: 'USD' | 'EGP';
  counted: number | null;
  expected: number | null;
  difference: number | null;
  closedBy: string | null;
  closedByName: string | null;
  note: string | null;
};

export type ShiftPayments = Array<{ id: string; no: string; amount: number; currency: 'USD' | 'EGP'; method: string; invoice: string; by: string; at: string }>;
export type ShiftExpenses = Array<{ id: string; category: string; description: string; amount: number; currency: 'USD' | 'EGP'; by: string; at: string }>;

export const api = {
  me: () => get<{ user: User | null }>('/api/auth/me'),
  login: (email: string, password: string) =>
    send<{ user: User; sessionTtlMinutes: number }>('/api/auth/login', 'POST', { email, password }),
  logout: () => send<{ ok: boolean }>('/api/auth/logout', 'POST'),

  dashboard: () => get<Dashboard>('/api/dashboard'),
  invoices: () => get<{ invoices: MoneyInvoice[]; totals: MoneyTotals }>('/api/invoices'),
  expenses: () => get<{ expenses: Expense[]; cash: CashDay }>('/api/expenses'),
  plan: () => get<Plan>('/api/plan'),
  portal: () => get<{ currency: 'USD' | 'EGP'; customers: PortalParty[]; lines: PortalParty[] }>('/api/portal'),
  portalAccount: (kind: 'customer' | 'line', key: string) =>
    get<PortalAccount>('/api/portal/' + kind + '/' + encodeURIComponent(key)),
  repairs: () => get<{ repairs: Repair[] }>('/api/repairs'),
  containerRepairs: (id: string) => get<{ repairs: Repair[] }>('/api/containers/' + encodeURIComponent(id) + '/repairs'),
  surveyRepair: (containerId: string, body: { damageCode: string; surveyedBy: string; estimate: number; currency: 'USD' | 'EGP'; note?: string }) =>
    send<{ repair: Repair }>('/api/containers/' + encodeURIComponent(containerId) + '/repairs', 'POST', body),
  approveRepair: (id: string, body: { approvedBy: string; chargeAmount: number }) =>
    send<{ repair: Repair }>('/api/repairs/' + encodeURIComponent(id) + '/approve', 'POST', body),
  finishRepair: (id: string, body: { workshop: string; repairCost: number }) =>
    send<{ repair: Repair }>('/api/repairs/' + encodeURIComponent(id) + '/done', 'POST', body),
  billRepair: (id: string) =>
    send<{ repair: Repair; invoiceId: string; invoiceNo: string; total: number }>('/api/repairs/' + encodeURIComponent(id) + '/bill', 'POST', {}),
  shift: () => get<{ shift: Shift | null; lastClosed: Shift | null; movements: { payments: ShiftPayments; expenses: ShiftExpenses } }>('/api/shift'),
  openShift: (body: { cashier: string; float: number; currency: 'USD' | 'EGP' }) => send<{ shift: Shift }>('/api/shift/open', 'POST', body),
  closeShift: (body: { id: string; counted: number; closedBy: string; note?: string }) => send<{ shift: Shift }>('/api/shift/close', 'POST', body),
  addExpense: (body: { category: string; description: string; amount: number; currency: 'USD' | 'EGP'; paidBy: string }) =>
    send<{ expense: Expense }>('/api/expenses', 'POST', body),
  invoicePayments: (id: string) => get<{ payments: MoneyPayment[] }>('/api/invoices/' + encodeURIComponent(id) + '/payments'),
  issueInvoice: (containerId: string) => send<{ invoice: MoneyInvoice }>('/api/containers/' + encodeURIComponent(containerId) + '/invoice', 'POST', {}),
  takePayment: (invoiceId: string, body: { amount: number; currency: 'USD' | 'EGP'; method: 'cash' | 'bank' | 'cheque'; receivedBy: string; reference?: string; note?: string }) =>
    send<{ payment: MoneyPayment; invoice: MoneyInvoice }>('/api/invoices/' + encodeURIComponent(invoiceId) + '/payments', 'POST', body),
  containers: (params: { q?: string; status?: string; trade?: string; page?: number; pageSize?: number } = {}) =>
    get<ContainersPage>('/api/containers' + qs(params)),
  container: (id: string) => get<{ container: ContainerDetail }>('/api/containers/' + encodeURIComponent(id)),
  move: (id: string, body: { staffId: string; block: string; row: number; tier: number; note?: string }) =>
    send<{ container: ContainerDetail }>('/api/containers/' + encodeURIComponent(id) + '/move', 'POST', body),
  gateOut: (id: string, body: { staffId: string; releasedTo: string; condition: 'good' | 'damaged'; damageNote?: string; signatureName?: string }) =>
    send<{ container: ContainerDetail; invoice: Invoice }>('/api/containers/' + encodeURIComponent(id) + '/gate-out', 'POST', body),
  qrLink: (id: string) => get<{ url: string }>('/api/containers/' + encodeURIComponent(id) + '/qr-link'),
  files: (subjectType: string, subjectId: string) =>
    get<{ files: FileRecord[] }>('/api/attachments?subjectType=' + subjectType + '&subjectId=' + encodeURIComponent(subjectId)),
  uploadFile: async (subjectType: string, subjectId: string, kind: string, file: File) => {
    const fd = new FormData();
    fd.set('subjectType', subjectType);
    fd.set('subjectId', subjectId);
    fd.set('kind', kind);
    fd.set('file', file);
    const res = await fetch('/api/attachments', { method: 'POST', body: fd, credentials: 'include' });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) throw parseError(res.status, body);
    return body as { files: FileRecord[] };
  },
  deleteFile: (id: string) => send<{ ok: boolean }>('/api/attachments/' + id, 'DELETE', {}),
  uploadPhotos: async (id: string, files: File[]) => {
    const fd = new FormData();
    for (const file of files) fd.append('files', file);
    const res = await fetch('/api/containers/' + encodeURIComponent(id) + '/photos', { method: 'POST', body: fd, credentials: 'include' });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) throw parseError(res.status, body);
    return body as { container: ContainerDetail };
  },

  vessels: () => get<{ vessels: Vessel[] }>('/api/vessels'),
  vessel: (id: string) => get<{ vessel: Vessel; containers: ContainerSummary[] }>('/api/vessels/' + encodeURIComponent(id)),
  createVessel: (body: { name: string; voyage: string; agent: string; berth: string; eta: string }) =>
    send<{ vessel: Vessel }>('/api/vessels', 'POST', body),
  setVesselStatus: (id: string, status: VesselStatus) =>
    send<{ vessel: Vessel }>('/api/vessels/' + encodeURIComponent(id) + '/status', 'POST', { status }),
  addService: (id: string, body: { kind: ServiceKind; qty: number; unitPrice: number; staffId?: string; note?: string }) =>
    send<{ vessel: Vessel }>('/api/vessels/' + encodeURIComponent(id) + '/services', 'POST', body),

  previewManifest: (body: ImportFile) => send<ManifestPreview>('/api/manifest/preview', 'POST', body),
  commitManifest: (body: ImportFile & { vesselId: string }) =>
    send<{ ok: boolean; created: string[]; skipped: number; vessel: Vessel }>('/api/manifest/commit', 'POST', body),

  tariff: () => get<{ tariff: Tariff }>('/api/tariff'),
  saveTariff: (body: Partial<Tariff>) => send<{ tariff: Tariff }>('/api/tariff', 'PUT', body),

  staff: () => get<{ staff: StaffOut[]; positions: PositionOut[]; today: { moves: number } }>('/api/staff'),
  addStaff: (body: { nameAr: string; nameEn: string; position: string; shift: string; payBasis: PayBasis; rate: number; phone?: string }) =>
    send<{ staff: StaffOut }>('/api/staff', 'POST', body),
  patchStaff: (id: string, body: { payBasis?: PayBasis; rate?: number; shift?: string; active?: boolean }) =>
    send<{ staff: StaffOut }>('/api/staff/' + encodeURIComponent(id), 'PATCH', body),

  reports: () => get<Reports>('/api/reports'),
  map: () => get<YardMap>('/api/map'),
  warehouses: () => get<{ warehouses: WarehouseRow[]; totals: { count: number; capacity: number; used: number; percent: number } }>('/api/warehouses'),
  warehouse: (id: string) => get<WarehouseDetail>('/api/warehouses/' + encodeURIComponent(id)),
  createWarehouse: (body: { nameAr: string; nameEn: string; zoneAr: string; areaM2: number; capacityM3: number; managerStaffId?: string }) =>
    send<{ warehouse: WarehouseRow }>('/api/warehouses', 'POST', body),
  warehouseMove: (id: string, body: { kind: 'in' | 'out'; docNo: string; description: string; qty: number; volumeM3: number; customer?: string; staffId: string; itemId?: string }) =>
    send<WarehouseDetail>('/api/warehouses/' + encodeURIComponent(id) + '/move', 'POST', body),
  alerts: () => get<{ alerts: Alert[]; counts: { freeEnding: number; overdue: number } }>('/api/alerts'),
  notifications: () => get<{ notifications: NotificationItem[]; generatedAt: string }>('/api/notifications'),
  audit: (limit = 60) => get<{ entries: AuditEntry[]; chain: AuditChain }>('/api/audit' + qs({ limit })),
  resetDemo: () => send<{ ok: boolean }>('/api/demo/reset', 'POST'),

  profile: () => get<{ profile: Profile }>('/api/profile'),
  saveProfile: (body: { nameAr: string; nameEn: string; phone: string; lang: Lang; notify: boolean }) =>
    send<{ profile: Profile }>('/api/profile', 'PUT', body),
  changePassword: (current: string, next: string) =>
    send<{ ok: boolean }>('/api/profile/password', 'POST', { current, next }),

  publicCard: (token: string) => get<{ card: PublicCard }>('/api/public/container/' + encodeURIComponent(token))
};
