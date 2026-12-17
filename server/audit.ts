// Tamper-evident audit trail: every entry carries the hash of the entry before it,
// so changing or removing a past record breaks the chain and verification says where.
import crypto from 'node:crypto';

export const GENESIS = 'GENESIS';
export type AuditInput = { actor?: string; action?: string; subject?: string; detail?: unknown; at?: string };
export type AuditEntry = Required<Pick<AuditInput, 'actor' | 'action' | 'subject'>> & {
  seq: number; at: string; detail: unknown; prevHash: string; hash: string;
};
let entries: AuditEntry[] = [];
let sink: ((e: AuditEntry) => void | Promise<void>) | null = null;

// The store hangs its per-record persistence here, so the audit chain is saved
// the moment an entry is appended rather than in a batch afterwards.
export function onAppend(fn: (e: AuditEntry) => void | Promise<void>) { sink = fn; }

/** Objects written to a jsonb column come back with their keys in the database's
 *  own order, not the order they were built in, so a hash taken over the raw
 *  JSON would stop matching after the round trip and the chain would report a
 *  break that never happened. The detail is therefore normalised before it is
 *  hashed: keys sorted, at every depth, on both the way in and the way back. */
const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = stable((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
};

const canonical = (e: Omit<AuditEntry, 'hash'>) =>
  JSON.stringify([e.seq, e.at, e.actor, e.action, e.subject, stable(e.detail ?? null), e.prevHash]);

// When the store is shared, sequence numbers and the previous hash come from it,
// so two instances appending at once cannot hand out the same number and quietly
// overwrite each other's record.
type Allocator = () => Promise<{ seq: number; prevHash: string }>;
let allocator: Allocator | null = null;
export function useAllocator(fn: Allocator | null) { allocator = fn; }

// A store that can allocate the number, read the previous hash and insert the
// record in one transaction takes over the whole append: the chain is then
// written by the database, not assembled here and sent there.
type Writer = (input: AuditInput) => Promise<AuditEntry>;
let writer: Writer | null = null;
export function useWriter(fn: Writer | null) { writer = fn; }

export function build({ actor, action, subject, detail = null, at }: AuditInput, seq: number, prevHash: string): AuditEntry {
  const entry = {
    seq,
    at: at ?? new Date().toISOString(),
    actor: String(actor || 'system'),
    action: String(action || 'unknown'),
    subject: String(subject || ''),
    detail: detail ?? null,
    prevHash
  };
  return { ...entry, hash: crypto.createHash('sha256').update(canonical(entry)).digest('hex') };
}

export async function append(input: AuditInput): Promise<AuditEntry> {
  if (writer) {
    const entry = await writer(input);
    entries.push(entry);
    return entry;
  }
  const from = allocator ? await allocator() : { seq: entries.length + 1, prevHash: entries.at(-1)?.hash ?? GENESIS };
  const record = build(input, from.seq, from.prevHash);
  entries.push(record);
  // Awaited, so a record that was appended is already stored when the request
  // that appended it answers.
  await sink?.(record);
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

/** Every ordering of a small object's keys. Entries sealed before the canonical
 *  rule hashed their detail in the order the code happened to build it, and the
 *  jsonb column hands it back in another order; the values are what carry
 *  meaning, so a hash that matches any ordering of the same keys and values is
 *  the same record. Kept to six keys, which is every detail the trail writes. */
const orderings = (value: unknown): Array<Record<string, unknown>> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [{}];
  const keys = Object.keys(value as Record<string, unknown>);
  if (keys.length > 6) return [value as Record<string, unknown>];
  const out: Array<Record<string, unknown>> = [];
  const walk = (left: string[], acc: Record<string, unknown>) => {
    if (left.length === 0) { out.push({ ...acc }); return; }
    for (let i = 0; i < left.length; i += 1) {
      const key = left[i] as string;
      walk([...left.slice(0, i), ...left.slice(i + 1)], { ...acc, [key]: (value as Record<string, unknown>)[key] });
    }
  };
  walk(keys, {});
  return out;
};

const hashOf = (e: Omit<AuditEntry, 'hash'>, detail: unknown) =>
  crypto.createHash('sha256').update(JSON.stringify([e.seq, e.at, e.actor, e.action, e.subject, detail, e.prevHash])).digest('hex');

/** True when the stored hash is the one this entry's own fields produce. */
const intact = (e: AuditEntry): boolean => {
  if (hashOf(e, stable(e.detail ?? null)) === e.hash) return true;
  for (const ordering of orderings(e.detail ?? null)) {
    if (hashOf(e, ordering) === e.hash) return true;
  }
  return false;
};

export function verify() {
  let prev = GENESIS;
  let sealedOldWay = 0;
  for (const e of entries) {
    const ok = intact(e);
    if (hashOf(e, stable(e.detail ?? null)) !== e.hash && ok) sealedOldWay += 1;
    if (e.prevHash !== prev || !ok) {
      return { ok: false, count: entries.length, brokenAt: e.seq, head: entries.at(-1)?.hash ?? GENESIS, sealedOldWay };
    }
    prev = e.hash;
  }
  return { ok: true, count: entries.length, brokenAt: null, head: prev, sealedOldWay };
}

export function reset(seedEntries: AuditInput[] = []) {
  entries = [];
  for (const e of seedEntries) entries.push(build(e, entries.length + 1, entries.at(-1)?.hash ?? GENESIS));
}

// Used only by the tamper test to prove verification catches an edited record.
export function tamper(seq: number, patch: Partial<AuditEntry>) {
  const e = entries.find((x) => x.seq === seq);
  if (e) Object.assign(e, patch);
  return e || null;
}
