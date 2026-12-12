export const WEIGHT_TOLERANCE = 0.05;
export const LATE_GRACE_MIN = 30;

const AR_DIGITS: Readonly<Record<string, string>> = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9' };

export function normalizePlate(v: unknown = '') {
  let s = String(v).toUpperCase().replace(/[٠-٩]/g, (d) => AR_DIGITS[d] || d);
  s = s.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  return s.replace(/[^0-9A-Z\u0600-\u06FF]/g, '');
}
export function normalizeDigits(v: unknown = '') {
  return String(v).replace(/[٠-٩]/g, (d) => AR_DIGITS[d] || d).replace(/\D/g, '');
}
export function normalizeContainer(v: unknown = '') {
  return String(v).toUpperCase().replace(/[^0-9A-Z]/g, '');
}

type CheckSubject = {
  plate: string; container: string; driverId: string; expectedWeightKg: number;
  expectedArrival: string; appointmentWindow?: { to: string }; sealNo?: string;
};
type Measured = { plate: string; container: string; driverId: string; weightKg: string | number | null; sealNo?: string };
type CheckKey = 'plate' | 'container' | 'driverId' | 'seal' | 'weight' | 'window';
export type Check = { key: CheckKey; ok: boolean; expected: string | number; actual?: string | number | null; lateMin?: number; diffKg?: number | null; diffPct?: number | null };

export function evaluate(booking: CheckSubject, input: Measured, now = new Date()) {
  const plateOk = normalizePlate(input.plate) === normalizePlate(booking.plate);
  const containerOk = normalizeContainer(input.container) === normalizeContainer(booking.container);
  // The seal on the door is the one thing a container cannot fake: when the
  // booking carries a seal number it is checked like the plate.
  const seal = booking.sealNo?.trim();
  const sealOk = !seal || String(input.sealNo || '').trim().toUpperCase().replace(/[^0-9A-Z]/g, '') ===
    seal.toUpperCase().replace(/[^0-9A-Z]/g, '');

  const weight = Number(input.weightKg);
  const expected = booking.expectedWeightKg;
  const weightValid = Number.isFinite(weight) && weight > 0;
  const diff = weightValid ? weight - expected : null;
  const diffPct = diff !== null ? Math.abs(diff) / expected : null;
  const weightOk = diffPct !== null && diffPct <= WEIGHT_TOLERANCE;

  const driverId = normalizeDigits(input.driverId);
  const driverOk = driverId.length > 0 && driverId === normalizeDigits(booking.driverId);

  const windowTo = new Date(booking.appointmentWindow?.to || booking.expectedArrival);
  const lateMin = Math.round((now.getTime() - windowTo.getTime()) / 60000);
  const windowOk = lateMin <= LATE_GRACE_MIN;

  const checks: Check[] = [
    { key: 'plate', ok: plateOk, expected: booking.plate, actual: input.plate || '' },
    { key: 'container', ok: containerOk, expected: booking.container, actual: input.container || '' },
    ...(seal ? [{ key: 'seal' as const, ok: sealOk, expected: seal, actual: input.sealNo || '' }] : []),
    { key: 'driverId', ok: driverOk, expected: booking.driverId, actual: driverId },
    { key: 'window', ok: windowOk, expected: windowTo.toISOString(), lateMin },
    {
      key: 'weight', ok: weightOk, expected: expected,
      actual: weightValid ? weight : null, diffKg: diff, diffPct
    }
  ];

  const failed = checks.filter((c) => !c.ok).map((c) => c.key);
  return { checks, failed, verdict: failed.length === 0 ? 'ok' as const : 'mismatch' as const };
}

export const REASONS = ['overweight', 'plate_mismatch', 'container_mismatch', 'driver_mismatch', 'outside_window', 'missing_doc'];

export function suggestReason(failed: readonly CheckKey[]) {
  if (failed.includes('weight')) return 'overweight';
  if (failed.includes('seal')) return 'container_mismatch';
  if (failed.includes('plate')) return 'plate_mismatch';
  if (failed.includes('container')) return 'container_mismatch';
  if (failed.includes('driverId')) return 'driver_mismatch';
  if (failed.includes('window')) return 'outside_window';
  return null;
}

export const WAITING_GRACE_MIN = 30;

export function waiting(booking: { hourlyRate?: number }, checkin: { at: string; permitAt?: string | null } | null | undefined) {
  if (!checkin || !checkin.permitAt) return { minutes: 0, billableMinutes: 0, hours: 0, rate: booking.hourlyRate || 0, amount: 0 };
  const minutes = Math.max(0, Math.round((Date.parse(checkin.permitAt) - Date.parse(checkin.at)) / 60000));
  const billableMinutes = Math.max(0, minutes - WAITING_GRACE_MIN);
  const rate = booking.hourlyRate || 0;
  const amount = Math.round((billableMinutes / 60) * rate * 100) / 100;
  return { minutes, billableMinutes, hours: Math.round((billableMinutes / 60) * 100) / 100, rate, amount };
}
