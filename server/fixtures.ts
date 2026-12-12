// Identifiers are intentionally distinguishable from real people and vehicles.
export const DEMO_CARRIER = { ar: 'الناقل التجريبي 06', en: 'Demo Carrier 06' };
export const demoDriverId = (n: number) => '00' + String(n).padStart(12, '0');
