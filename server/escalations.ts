// Trucks that missed their slot. The gate already refuses a late arrival past
// its grace window, but nothing was watching the ones that never turned up at
// all: they sat in "expected" for the rest of the shift. This sweep turns them
// into an escalation the supervisor can see and clear, with the minutes late
// and two levels so a truck an hour and a half late does not read like one that
// is ten minutes behind.
import * as store from './store.ts';
import * as notify from './notify.ts';
import type { Localized } from './domain.ts';

export const GRACE_MIN = 30;
export const CRITICAL_MIN = 75;

type Item = {id: string; bookingId: string; ref: string; plate: string; company: Localized; gate: string; windowTo: string; lateMin: number; level: 1 | 2; firstAt: string; at: string; ackedAt: string | null; ackedBy: string | null; note: string | null};
const items = new Map<string, Item>(); // bookingId -> escalation
let seq = 0;

export function sweep(now = new Date()) {
  const { bookings } = store.get();
  for (const b of bookings) {
    if (b.status !== 'expected' && b.status !== 'exception') continue;
    const to = new Date(b.appointmentWindow?.to || b.expectedArrival).getTime();
    const lateMin = Math.round((now.getTime() - to) / 60000);
    if (!Number.isFinite(lateMin) || lateMin <= GRACE_MIN) continue;
    const level = lateMin >= CRITICAL_MIN ? 2 : 1;
    const existing = items.get(b.id);
    if (!existing) {
      seq += 1;
      items.set(b.id, {
        id: 'ES-' + String(seq).padStart(4, '0'),
        bookingId: b.id,
        ref: b.ref,
        plate: b.plate,
        company: b.company,
        gate: b.gate,
        windowTo: b.appointmentWindow?.to || b.expectedArrival,
        lateMin,
        level,
        firstAt: now.toISOString(),
        at: now.toISOString(),
        ackedAt: null,
        ackedBy: null,
        note: null
      });
      notify.raise('window_missed', b.ref, b.id, now.toISOString());
    } else {
      existing.lateMin = lateMin;
      if (existing.level < level) {
        existing.level = level;
        existing.at = now.toISOString();
      }
    }
  }
  // A truck that checked in or was decided is no longer an open escalation.
  for (const [id, e] of items) {
    const b = store.findBooking(id);
    if (!b || (b.status !== 'expected' && b.status !== 'exception')) items.delete(id);
  }
  return items;
}

export function list(now = new Date()) {
  sweep(now);
  return [...items.values()]
    .filter((e) => !e.ackedAt)
    .sort((a, b) => b.level - a.level || b.lateMin - a.lateMin);
}

export function ack(ref: string, actor: string, note = '') {
  sweep();
  const entry = [...items.values()].find((e) => e.ref === ref);
  if (!entry) return null;
  entry.ackedAt = new Date().toISOString();
  entry.ackedBy = actor;
  entry.note = note || null;
  return entry;
}

export function reset() {
  items.clear();
  seq = 0;
}
