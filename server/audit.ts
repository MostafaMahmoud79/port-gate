// Tamper-evident audit trail: every entry carries the hash of the entry before it,
// so changing or removing a past record breaks the chain and verification says where.
import crypto from 'node:crypto';

const GENESIS = 'GENESIS';
export type AuditInput = { actor?: string; action?: string; subject?: string; detail?: unknown };
export type AuditEntry = Required<Pick<AuditInput, 'actor' | 'action' | 'subject'>> & {
  seq: number; at: string; detail: unknown; prevHash: string; hash: string;
};
let entries: AuditEntry[] = [];
let sink: ((e: AuditEntry) => void) | null = null;

// The store hangs its per-record persistence here, so the audit chain is saved
// the moment an entry is appended rather than in a batch afterwards.
export function onAppend(fn: (e: AuditEntry) => void) { sink = fn; }

const canonical = (e: Omit<AuditEntry, 'hash'>) =>
  JSON.stringify([e.seq, e.at, e.actor, e.action, e.subject, e.detail ?? null, e.prevHash]);

export function append({ actor, action, subject, detail = null }: AuditInput) {
  const prevHash = entries.at(-1)?.hash ?? GENESIS;
  const entry = {
    seq: entries.length + 1,
    at: new Date().toISOString(),
    actor: String(actor || 'system'),
    action: String(action || 'unknown'),
    subject: String(subject || ''),
    detail: detail ?? null,
    prevHash
  };
  const record: AuditEntry = { ...entry, hash: crypto.createHash('sha256').update(canonical(entry)).digest('hex') };
  entries.push(record);
  sink?.(record);
  return record;
}

export function list(limit = 100) {
  return entries.slice(Math.max(0, entries.length - limit)).reverse();
}

export function entriesSnapshot(): AuditEntry[] { return entries.slice(); }

// Restored entries are trusted as written: the hashes are what verify() checks.
export function restore(saved: AuditEntry[]) {
  entries = saved.slice().sort((a, b) => a.seq - b.seq);
}

export function count() {
  return entries.length;
}

export function verify() {
  let prev = GENESIS;
  for (const e of entries) {
    const recomputed = crypto.createHash('sha256').update(canonical(e)).digest('hex');
    if (e.prevHash !== prev || recomputed !== e.hash) {
      return { ok: false, count: entries.length, brokenAt: e.seq, head: entries.at(-1)?.hash ?? GENESIS };
    }
    prev = e.hash;
  }
  return { ok: true, count: entries.length, brokenAt: null, head: prev };
}

export function reset(seedEntries: AuditInput[] = []) {
  entries = [];
  for (const e of seedEntries) append(e);
}

// Used only by the tamper test to prove verification catches an edited record.
export function tamper(seq: number, patch: Partial<AuditEntry>) {
  const e = entries.find((x) => x.seq === seq);
  if (e) Object.assign(e, patch);
  return e || null;
}
