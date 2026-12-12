import { boolean, both, dictionary, either, list, nullable, number, oneOf, optional, record, string, unknownValue } from './parse.ts';

export const parseBi = record({ ar: string, en: string });
export const parseUser = record({ username: string, email: optional(string), role: oneOf('guard', 'supervisor', 'manager', 'carrier'), name: parseBi, company: optional(nullable(parseBi)) });
export const parseProfile = record({ username: string, email: optional(string), role: string, name: record({ ar: string, en: string }), phone: string, lang: oneOf('ar', 'en'), avatar: nullable(string), shift: nullable(string), gate: nullable(string), graceMinutes: nullable(number), hourlyRate: nullable(number), notify: dictionary(boolean) });
export const parseImportVerdict = oneOf('ok', 'warn', 'error');
export const parseImportIssue = record({ code: string, value: optional(either(string, number)) });
export const parseImportRow = record({ rowNo: number, status: parseImportVerdict, errors: list(parseImportIssue), notes: list(parseImportIssue), data: record({ ref: string, plate: string, container: string, company: string, driver: string, driverPhone: string, weightKg: nullable(number), arrival: nullable(string), gate: string, cargo: string }) });
export const parseImportPreview = record({ ok: boolean, unknown: list(record({ index: number, header: string })), columns: dictionary(number), summary: record({ ok: number, warn: number, error: number }), rows: list(parseImportRow) });
export const parseCheck = record({ key: oneOf('plate', 'container', 'seal', 'weight', 'window', 'driverId'), ok: boolean, expected: either(string, number), actual: optional(either(string, number, oneOf(null))), diffKg: optional(nullable(number)), diffPct: optional(nullable(number)), lateMin: optional(number) });
export const parseCheckin = record({ id: string, bookingId: string, plate: string, container: string, driverId: optional(string), weightKg: nullable(number), at: string, checks: list(parseCheck), raisedBy: optional(string), raisedAt: optional(string), verdict: oneOf('ok', 'mismatch'), reason: nullable(string), permitNo: nullable(string), permitAt: nullable(string), decision: oneOf('auto', 'approved', 'rejected', null), decisionNote: nullable(string), decidedAt: nullable(string), decidedBy: optional(nullable(string)) });
export const parseAttachment = record({ id: string, bookingId: string, stage: oneOf('document', 'evidence'), filename: string, mimeType: string, size: number, uploadedBy: string, uploadedAt: string });
export const parseWaiting = record({ minutes: number, billableMinutes: number, hours: number, rate: number, amount: number });
export const parseBookingCustoms = record({ status: oneOf('released', 'pending', 'held'), declarationNo: string, current: string, blocked: nullable(string), missingDocs: list(string), canRelease: boolean, releasedAt: nullable(string), importer: parseBi, broker: parseBi, rejection: nullable(record({ reason: string, note: string, at: string })), steps: list(record({ key: string, state: oneOf('done', 'active', 'blocked', 'pending') })) });
export const parseBooking = record({ id: string, ref: string, plate: string, driver: parseBi, phone: string, company: parseBi, container: string, cargo: parseBi, expectedWeightKg: number, expectedArrival: string, gate: string, status: oneOf('expected', 'checked_in', 'permitted', 'exception', 'rejected'), checkin: nullable(parseCheckin), attachments: list(parseAttachment), waiting: parseWaiting, appointmentWindow: record({ from: string, to: string }), driverId: string, cargoReleased: boolean, hourlyRate: number, shippingLine: optional(parseBi), sealNo: optional(string), blNo: optional(string), dock: optional(string), truckType: optional(parseBi), priority: optional(oneOf('normal', 'priority')), passUrl: string, statusUrl: string, statementUrl: optional(string), customs: optional(nullable(parseBookingCustoms)), timeline: optional(list(record({ at: string, key: string, reason: optional(string), by: optional(nullable(string)), note: optional(nullable(string)), permitNo: optional(string) }))) });
export const parseBookingsPage = record({ bookings: list(parseBooking), count: number, page: number, pageSize: number, totalPages: number, counts: dictionary(number) });
export const parseAuditEntry = record({ seq: number, at: string, actor: string, action: string, subject: string, detail: nullable(dictionary(unknownValue)), prevHash: string, hash: string });
export const parseAuditChain = record({ ok: boolean, count: number, brokenAt: nullable(number), head: string });
export const parseDashboard = record({ expectedToday: number, enteredToday: number, waiting: number, exceptionsPending: number, rejectedToday: number, exceptionsTotal: number, avgPermitMinutes: number, avgArrivalToPermitMinutes: number, topReason: nullable(string), reasonRows: list(record({ reason: string, count: number, share: number })), companies: list(record({ name: parseBi, bookings: number, late: number, avgDelayMin: number })), hourly: list(record({ hour: number, expected: number, entered: number })), generatedAt: string });
export const parseQueueGate = record({ gate: string, waiting: number, avgWaitMin: number, current: nullable(record({ ref: string, plate: string, company: parseBi, driver: parseBi, reason: nullable(string), standingMin: number })), trucks: list(record({ ref: string, plate: string, company: parseBi, status: string, waitMin: number })) });
export const parseTrip = record({ ref: string, plate: string, container: string, company: parseBi, cargo: parseBi, driver: parseBi, gate: string, dock: optional(string), status: string, appointmentWindow: record({ from: string, to: string }), expectedArrival: string, cargoReleased: boolean, permitNo: nullable(string), reason: nullable(string), waiting: parseWaiting, timeline: list(record({ at: string, key: string, reason: optional(string), by: optional(nullable(string)), note: optional(nullable(string)), permitNo: optional(string) })) });
export const parseStatementTrip = record({ ref: string, plate: string, container: string, company: parseBi, gate: string });
export const parseStatement = both(record({ minutes: number, billableMinutes: number, rate: number, amount: number }), record({ graceMinutes: number, arrivalAt: string, permitAt: string, permitNo: string, issuedAt: string }));
export const parseAppointment = record({ id: string, ref: string, plate: string, company: parseBi, cargo: parseBi, gate: string, dock: optional(string), status: string, cargoReleased: boolean, appointmentWindow: record({ from: string, to: string }), expectedArrival: string });
export const parseCustomsStanding = record({ current: string, blocked: nullable(string), missingDocs: list(string), canRelease: boolean, released: boolean });
export const parseCustomsSummary = record({ id: string, ref: string, plate: string, company: parseBi, importer: parseBi, broker: parseBi, hs: record({ code: string, ar: string, en: string }), declarationNo: string, ucr: string, releaseStatus: oneOf('released', 'pending', 'held'), releasedAt: nullable(string), cargoReleased: boolean, gate: string, status: string, standing: parseCustomsStanding });
export const parseCustomsStep = record({ key: string, state: oneOf('done', 'active', 'blocked', 'pending'), at: nullable(string), note: optional(nullable(string)), by: optional(string) });
export const parseCustomsDoc = record({ key: string, received: boolean, receivedAt: nullable(string), receivedBy: optional(string) });
export const parseCustomsAmendment = record({ at: string, by: string, field: string, from: string, to: string, reason: string });
export const parseCustomsRejection = record({ at: string, by: string, reason: string, note: string, resolvedAt: nullable(string) });
export const parseCustomsFile = record({ declarationNo: string, ucr: string, importer: parseBi, broker: parseBi, hs: record({ code: string, ar: string, en: string }), releaseStatus: oneOf('released', 'pending', 'held'), releasedAt: nullable(string), steps: list(parseCustomsStep), documents: list(parseCustomsDoc), amendments: list(parseCustomsAmendment), rejections: list(parseCustomsRejection) });
export const parseCustomsDetail = record({ file: parseCustomsFile, summary: parseCustomsSummary, standing: parseCustomsStanding });
export const parsePublicQueue = record({ company: parseBi, gates: list(record({ gate: string, waiting: number, trucks: list(record({ ref: string, plate: string, status: string, waitMin: number, windowTo: string, late: boolean, position: number })) })), total: number, generatedAt: string });
export const parseEscalation = record({ id: string, bookingId: string, ref: string, plate: string, company: parseBi, gate: string, windowTo: string, lateMin: number, level: number, firstAt: string, at: string });
export const parseAnalytics = record({ date: string, currency: string, gateFee: number, capacity: number, expected: number, entered: number, utilisation: number, revenue: record({ total: number, waiting: number, fees: number, perTruck: number }), hours: list(record({ hour: number, entered: number, expected: number, waiting: number, fees: number, revenue: number, capacity: number })), gates: list(record({ gate: string, capacity: number, booked: number, entered: number, utilisation: number, avgWaitMin: number, turnaroundMin: number, waiting: number, fees: number, revenue: number })), companies: list(record({ name: parseBi, trucks: number, entered: number, revenue: number })), generatedAt: string });
export const parseServiceState = record({ booked: number, capacity: number, available: number, state: oneOf('open', 'full', 'past') });
export const parseGateSlot = record({ gate: string, from: string, to: string, hour: number, minute: number, capacity: number, booked: number, available: number, state: oneOf('open', 'full', 'past'), services: dictionary(parseServiceState) });
export const parseSlotsDay = record({ date: string, dates: list(string), gates: list(record({ gate: string, slots: list(parseGateSlot), open: number, capacity: number, services: list(record({ key: string, capacity: number, open: number })) })), slotMinutes: number, capacity: number, openFrom: number, openTo: number, services: list(record({ key: string, ar: string, en: string })), cargo: list(record({ key: string, ar: string, en: string })), generatedAt: string });

export const schema = {
  me: record({ user: nullable(parseUser) }),
  notificationRead: record({ ok: boolean }),
  notificationsReadAll: record({ marked: number }),
  profile: record({ profile: parseProfile }),
  saveProfile: record({ profile: parseProfile }),
  changePassword: record({ ok: boolean }),
  login: record({ user: parseUser, sessionTtlMinutes: number }),
  logout: record({ ok: oneOf(true) }),
  importPreview: parseImportPreview,
  importCommit: record({ ok: boolean, created: list(string), skipped: number }),
  suggest: record({ plates: list(string), containers: list(string), drivers: list(string) }),
  bookings: parseBookingsPage,
  booking: record({ booking: parseBooking }),
  preview: record({ checks: list(parseCheck), failed: list(string), verdict: oneOf('ok', 'mismatch'), suggestedReason: nullable(string) }),
  checkin: record({ checkin: parseCheckin, checks: list(parseCheck), verdict: oneOf('ok', 'mismatch') }),
  permit: record({ checkin: parseCheckin, booking: parseBooking, waiting: parseWaiting }),
  escalate: record({ checkin: parseCheckin }),
  exceptions: record({ exceptions: list(parseBooking), count: number }),
  decide: record({ booking: parseBooking }),
  audit: record({ entries: list(parseAuditEntry), chain: parseAuditChain }),
  dashboard: parseDashboard,
  queue: record({ gates: list(parseQueueGate), totalWaiting: number, generatedAt: string }),
  publicTrip: record({ trip: parseTrip, expiresInDays: number }),
  statement: record({ trip: parseStatementTrip, statement: parseStatement }),
  publicStatement: record({ trip: parseStatementTrip, statement: parseStatement }),
  appointments: record({ appointments: list(parseAppointment), count: number }),
  reserveWindow: record({ ok: oneOf(true), booking: parseBooking }),
  docsConfig: record({ apiKey: string, baseUrl: string, tokenTtlDays: number }),
  customs: record({ files: list(parseCustomsSummary), count: number, counts: dictionary(number) }),
  customsFile: parseCustomsDetail,
  receiveDoc: record({ file: parseCustomsFile, standing: parseCustomsStanding }),
  releaseCustoms: record({ file: parseCustomsFile, summary: parseCustomsSummary, standing: parseCustomsStanding }),
  amendCustoms: record({ file: parseCustomsFile, standing: parseCustomsStanding }),
  removeAttachment: record({ ok: oneOf(true) }),
  resetDemo: record({ ok: boolean, at: string, bookings: number }),
  queueLink: record({ company: parseBi, url: string, expiresInDays: number }),
  publicQueue: parsePublicQueue,
  escalations: record({ escalations: list(parseEscalation), graceMin: number, criticalMin: number }),
  ackEscalation: record({ escalation: parseEscalation }),
  analytics: parseAnalytics,
  carrierSlots: parseSlotsDay,
  carrierBookings: record({ bookings: list(parseBooking), company: parseBi, count: number, today: string }),
  carrierBook: record({ booking: parseBooking }),
  reports: record({ expectedToday: number, enteredToday: number, waiting: number, exceptionsPending: number, rejectedToday: number, avgCheckinMinutes: number, topReason: nullable(string), reasonRows: list(record({ reason: string, count: number })), byHour: list(record({ hour: number, entered: number, expected: number })), generatedAt: string }),
  upload: record({ attachments: list(parseAttachment), booking: parseBooking }),
};
