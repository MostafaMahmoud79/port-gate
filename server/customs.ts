// Customs file (the broker's side): one file per shipment, a chain of agency steps,
// a document checklist, amendments and rejections. Releasing a file here is what
// sets cargoReleased on the booking, which is what the appointment board checks.

export const STEP_KEYS = ['manifest', 'declaration', 'inspection', 'duty', 'release'] as const;
export const DOC_KEYS = ['invoice', 'packing', 'bl', 'origin', 'permit'] as const;

const IMPORTERS = Array.from({ length: 5 }, (_, i) => ({ ar: 'مستورد تجريبي ' + (i + 1), en: 'Demo Importer ' + (i + 1) }));
const BROKERS = Array.from({ length: 4 }, (_, i) => ({ ar: 'مخلّص جمركي تجريبي ' + (i + 1), en: 'Demo Customs Broker ' + (i + 1) }));

const HS = [
  { code: '8471.30', ar: 'أجهزة كمبيوتر محمولة', en: 'Portable computers' },
  { code: '7219.34', ar: 'لفائف صلب مقاوم للصدأ', en: 'Stainless steel coils' },
  { code: '0901.21', ar: 'بن محمص', en: 'Roasted coffee' },
  { code: '3907.61', ar: 'راتنجات بولي إيثيلين', en: 'Polyethylene resin' },
  { code: '3004.90', ar: 'أدوية معبأة', en: 'Packaged medicaments' },
  { code: '1006.30', ar: 'أرز أبيض', en: 'Milled rice' }
];

type Localized = { ar: string; en: string };
export type DocKey = (typeof DOC_KEYS)[number];
export type StepKey = (typeof STEP_KEYS)[number];
export type CustomsStep = { key: StepKey; state: 'done' | 'pending' | 'active' | 'blocked'; at: string | null; note?: string | null; by?: string };
export type CustomsDoc = { key: DocKey; received: boolean; receivedAt: string | null; receivedBy?: string };
export type CustomsFile = {
  declarationNo: string; ucr: string; importer: Localized; broker: Localized; hs: Localized & { code: string };
  releaseStatus: 'released' | 'held' | 'pending'; releasedAt: string | null; steps: CustomsStep[]; documents: CustomsDoc[];
  amendments: {at: string; by: string; field: string; from: string; to: string; reason: string}[];
  rejections: {at: string; by: string; reason: string; note: string; resolvedAt: string | null}[];
};

function cyclic<T>(entries: readonly T[], index: number): T {
  const first = entries[0];
  if (first === undefined) throw new Error('Customs fixture list is empty');
  return entries[index % entries.length] ?? first;
}

const pad = (n: number, len: number) => String(n).padStart(len, '0');

export function buildCustomsFile(booking: {cargoReleased: boolean; expectedWeightKg: number}, i: number, now = new Date()): CustomsFile {
  const released = booking.cargoReleased;
  const held = !released && i % 2 === 1;
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60000).toISOString();

  const steps = STEP_KEYS.map<CustomsStep>((key, idx) => {
    if (released) return { key, state: 'done', at: at(300 - idx * 40) };
    if (idx < 2) return { key, state: 'done', at: at(280 - idx * 40) };
    if (idx === 2) {
      return held
        ? { key, state: 'blocked', at: at(180), note: 'rejection' }
        : { key, state: 'done', at: at(180) };
    }
    if (idx === 3) return { key, state: held ? 'pending' : 'active', at: null };
    return { key, state: 'pending', at: null };
  });

  const documents = DOC_KEYS.map((key) => {
    const alwaysThere = ['invoice', 'packing', 'bl'].includes(key);
    const received = released ? true : alwaysThere || key === 'permit';
    return {
      key,
      received,
      receivedAt: received ? at(260 - DOC_KEYS.indexOf(key) * 20) : null
    };
  });

  const file: CustomsFile = {
    declarationNo: 'EG-2026-' + pad(41820 + i * 37, 7),
    ucr: 'UCR-' + pad(8837201945 + i * 1013, 10),
    importer: cyclic(IMPORTERS, i),
    broker: cyclic(BROKERS, i),
    hs: cyclic(HS, i),
    releaseStatus: released ? 'released' : held ? 'held' : 'pending',
    releasedAt: released ? at(60) : null,
    steps,
    documents,
    amendments: [],
    rejections: []
  };

  if (!released) {
    file.amendments.push({
      at: at(150),
      by: 'broker',
      field: 'grossWeight',
      from: String(booking.expectedWeightKg),
      to: String(booking.expectedWeightKg + 240),
      reason: 'وزن البوليصة اتصحح بعد وزن الحاوية في المحطة'
    });
  }

  if (held) {
    file.rejections.push({
      at: at(140),
      by: 'inspection',
      reason: 'origin_doc_missing',
      note: 'شهادة المنشأ مش مرفوعة، الكشف اتوقف لحد ما ترفع',
      resolvedAt: null
    });
  }

  return file;
}

export function standing(file: CustomsFile) {
  const missingDocs = file.documents.filter((d) => !d.received).map((d) => d.key);
  const blockedStep = file.steps.find((s) => s.state === 'blocked') || null;
  const activeStep = file.steps.find((s) => s.state === 'active') || null;
  const nextStep = file.steps.find((s) => s.state === 'pending') || null;
  const current = blockedStep || activeStep || nextStep || null;
  return {
    current: current ? current.key : 'release',
    blocked: blockedStep ? blockedStep.key : null,
    missingDocs,
    canRelease: file.releaseStatus !== 'released' && missingDocs.length === 0 && !blockedStep,
    released: file.releaseStatus === 'released'
  };
}

// What the gate needs to know about a shipment's customs file, without the
// whole file: where it stands, what is missing, and whether it is released.
export function fileSummary(file: CustomsFile | null | undefined) {
  if (!file) return null;
  const st = standing(file);
  const rejection = (file.rejections || []).find((r) => !r.resolvedAt) || null;
  return {
    status: file.releaseStatus,
    declarationNo: file.declarationNo,
    current: st.current,
    blocked: st.blocked,
    missingDocs: st.missingDocs,
    canRelease: st.canRelease,
    releasedAt: file.releasedAt,
    importer: file.importer,
    broker: file.broker,
    rejection: rejection ? { reason: rejection.reason, note: rejection.note, at: rejection.at } : null,
    steps: (file.steps || []).map((s) => ({ key: s.key, state: s.state }))
  };
}

export function receiveDoc(file: CustomsFile, key: DocKey, actor: string) {
  const doc = file.documents.find((d) => d.key === key);
  if (!doc || doc.received) return null;
  doc.received = true;
  doc.receivedAt = new Date().toISOString();
  doc.receivedBy = actor;
  // a received origin certificate clears the inspection block
  const blocked = file.steps.find((s) => s.state === 'blocked');
  if (blocked && key === 'origin') {
    blocked.state = 'done';
    blocked.note = null;
    const duty = file.steps.find((s) => s.key === 'duty');
    if (duty && duty.state === 'pending') duty.state = 'active';
    const open = file.rejections.find((r) => !r.resolvedAt);
    if (open) open.resolvedAt = new Date().toISOString();
    if (file.releaseStatus === 'held') file.releaseStatus = 'pending';
  }
  return doc;
}

export function releaseFile(file: CustomsFile, actor: string) {
  const st = standing(file);
  if (st.released) return { error: 'already_released' };
  if (!st.canRelease) return { error: 'file_not_ready', missingDocs: st.missingDocs, blocked: st.blocked };
  const now = new Date().toISOString();
  for (const s of file.steps) {
    if (s.state !== 'done') {
      s.state = 'done';
      s.at = now;
    }
  }
  const final = file.steps.at(-1);
  if (final) final.by = actor;
  file.releaseStatus = 'released';
  file.releasedAt = now;
  return { ok: true, releasedAt: now };
}
