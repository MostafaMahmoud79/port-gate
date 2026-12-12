// Money and lane use for the shift: what the gate earned, where the lanes
// stood against their slot capacity, and which companies the money came from.
// Every number is derived from the same bookings and permits the rest of the
// app works on, so a figure here can always be traced to a trip.
import type { Booking, Checkin, Localized } from './domain.ts';
import * as store from './store.ts';
import { waiting } from './checks.ts';
import {
  GATE_IDS, SLOT_CAPACITY, SLOT_MINUTES, OPEN_HOUR, CLOSE_HOUR,
  cairoDateKey, cairoParts
} from './slots.ts';

// One price list for the demo: a gate fee per truck that passes, and the
// waiting charge that already comes off each booking's hourly rate.
export const GATE_FEE = 250;

const SLOTS_PER_DAY = ((CLOSE_HOUR - OPEN_HOUR) * 60) / SLOT_MINUTES;
export const LANE_CAPACITY = SLOTS_PER_DAY * SLOT_CAPACITY;

const inDay = (iso: string | null, dateKey: string) => !!iso && cairoDateKey(new Date(iso)) === dateKey;
const hourOf = (iso: string) => cairoParts(new Date(iso)).hour;

export function analytics(dateKey = cairoDateKey()) {
  const { bookings, checkins } = store.get();
  const dayBookings = bookings.filter((b) => inDay(b.expectedArrival, dateKey));
  const dayPermits = checkins.flatMap((checkin) => {
    const booking = store.findBooking(checkin.bookingId);
    if (!booking || !checkin.permitAt || !inDay(checkin.permitAt, dateKey)) return [];
    return [{ checkin, booking, permitAt: checkin.permitAt }];
  });

  const waitingOf = (r: {booking: Booking; checkin: Checkin}) => waiting(r.booking, r.checkin).amount;
  const waitingRevenue = dayPermits.reduce((sum, r) => sum + waitingOf(r), 0);
  const gateRevenue = dayPermits.length * GATE_FEE;
  const total = Math.round((waitingRevenue + gateRevenue) * 100) / 100;

  const hours = [];
  for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) {
    const permits = dayPermits.filter((r) => hourOf(r.permitAt) === h);
    const wait = permits.reduce((s, r) => s + waitingOf(r), 0);
    // Two different clocks: how long the truck queued before it reached the
    // barrier, and how long it then stood at the barrier until the permit.
    const waitMinutes = permits.map((r) => Math.max(0, Math.round(
      (Date.parse(r.checkin.at) - Date.parse(r.booking.appointmentWindow.from)) / 60000)));
    const turnaroundMinutes = permits.map((r) => Math.max(0, Math.round(
      (Date.parse(r.permitAt) - Date.parse(r.checkin.at)) / 60000)));
    hours.push({
      hour: h,
      entered: permits.length,
      expected: dayBookings.filter((b) => hourOf(b.expectedArrival) === h).length,
      waiting: Math.round(wait * 100) / 100,
      fees: permits.length * GATE_FEE,
      revenue: Math.round((wait + permits.length * GATE_FEE) * 100) / 100,
      capacity: SLOT_CAPACITY * GATE_IDS.length
    });
  }

  const gates = GATE_IDS.map((gate) => {
    const booked = dayBookings.filter((b) => b.gate === gate);
    const permits = dayPermits.filter((r) => r.booking.gate === gate);
    const wait = permits.reduce((s, r) => s + waitingOf(r), 0);
    // Two different clocks: how long the truck queued before it reached the
    // barrier, and how long it then stood at the barrier until the permit.
    const waitMinutes = permits.map((r) => Math.max(0, Math.round(
      (Date.parse(r.checkin.at) - Date.parse(r.booking.appointmentWindow.from)) / 60000)));
    const turnaroundMinutes = permits.map((r) => Math.max(0, Math.round(
      (Date.parse(r.permitAt) - Date.parse(r.checkin.at)) / 60000)));
    return {
      gate,
      capacity: LANE_CAPACITY,
      booked: booked.length,
      entered: permits.length,
      utilisation: Math.round((booked.length / LANE_CAPACITY) * 1000) / 10,
      avgWaitMin: waitMinutes.length ? Math.round(waitMinutes.reduce((a, b) => a + b, 0) / waitMinutes.length) : 0,
      turnaroundMin: turnaroundMinutes.length ? Math.round(turnaroundMinutes.reduce((a, b) => a + b, 0) / turnaroundMinutes.length) : 0,
      waiting: Math.round(wait * 100) / 100,
      fees: permits.length * GATE_FEE,
      revenue: Math.round((wait + permits.length * GATE_FEE) * 100) / 100
    };
  });

  const companies = new Map<string, {name: Localized; trucks: number; entered: number; revenue: number}>();
  for (const b of dayBookings) {
    const key = b.company.en;
    const row = companies.get(key) ?? { name: b.company, trucks: 0, entered: 0, revenue: 0 };
    row.trucks += 1;
    companies.set(key, row);
  }
  for (const r of dayPermits) {
    const row = companies.get(r.booking.company.en);
    if (!row) continue;
    row.entered += 1;
    row.revenue += waitingOf(r) + GATE_FEE;
  }

  const capacity = LANE_CAPACITY * GATE_IDS.length;
  return {
    date: dateKey,
    currency: 'EGP',
    gateFee: GATE_FEE,
    capacity,
    expected: dayBookings.length,
    entered: dayPermits.length,
    utilisation: Math.round((dayBookings.length / capacity) * 1000) / 10,
    revenue: {
      total,
      waiting: Math.round(waitingRevenue * 100) / 100,
      fees: gateRevenue,
      perTruck: dayPermits.length ? Math.round((total / dayPermits.length) * 100) / 100 : 0
    },
    hours,
    gates,
    companies: [...companies.values()]
      .map((c) => ({ ...c, revenue: Math.round(c.revenue * 100) / 100 }))
      .sort((a, b) => b.revenue - a.revenue || b.trucks - a.trucks),
    generatedAt: new Date().toISOString()
  };
}
