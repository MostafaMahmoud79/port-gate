import type { CustomsFile } from './customs.ts';
import type { Check } from './checks.ts';

export type Localized = { ar: string; en: string };
export type Role = 'guard' | 'supervisor' | 'manager' | 'carrier';
export type Status = 'expected' | 'checked_in' | 'permitted' | 'exception' | 'rejected';
export type Booking = {
  id: string; ref: string; plate: string; driver: Localized; phone: string; company: Localized;
  container: string; cargo: Localized; expectedWeightKg: number; expectedArrival: string;
  appointmentWindow: { from: string; to: string }; driverId: string; cargoReleased: boolean;
  hourlyRate: number; gate: string; status: Status; createdAt: string; updatedAt?: string;
  shippingLine: Localized; sealNo: string; blNo: string; dock: string; truckType: Localized;
  priority: 'normal' | 'priority'; searchKey: string; customsFile?: CustomsFile;
  service?: { key: string; ar: string; en: string }; source?: 'carrier'; imported?: boolean;
  // Who created it: the account, so its own list still shows a booking it made
  // under a typed company name.
  bookedBy?: string;
};
export type Checkin = {
  id: string; bookingId: string; plate: string; container: string; driverId?: string; sealNo?: string; weightKg: number | null;
  at: string; checks: Check[]; verdict: 'ok' | 'mismatch'; reason: string | null;
  permitNo: string | null; permitAt: string | null; decision: 'auto' | 'approved' | 'rejected' | null;
  decisionNote: string | null; decidedAt: string | null; decidedBy?: string | null;
  raisedBy: string; raisedAt: string; by: string;
};
export type Attachment = {
  id: string; bookingId: string; stage: 'document' | 'evidence'; filename: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf'; size: number;
  uploadedBy: string; uploadedAt: string;
};
