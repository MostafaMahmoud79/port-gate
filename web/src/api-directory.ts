import { boolean, fields, list, localized, localizedOrText, nullable, number, string } from './parse.ts';

const registryRow = (v: unknown) => fields(v, (get) => ({
  plate: string(get('plate')), driver: localizedOrText(get('driver')), driverId: string(get('driverId')),
  company: localizedOrText(get('company')), visits: number(get('visits')), exceptions: number(get('exceptions')),
  lastAt: nullable(string)(get('lastAt')), lastStatus: nullable(string)(get('lastStatus')),
}));
export type RegistryRow = ReturnType<typeof registryRow>;
export const parseRegistry = (v: unknown) => fields(v, (get) => ({ rows: list(registryRow)(get('rows')), count: number(get('count')) }));

const weighbridgeRow = (v: unknown) => fields(v, (get) => ({
  at: string(get('at')), ref: string(get('ref')), plate: string(get('plate')), container: string(get('container')),
  gate: nullable(string)(get('gate')), expectedKg: nullable(number)(get('expectedKg')), actualKg: nullable(number)(get('actualKg')),
  diffKg: nullable(number)(get('diffKg')), diffPct: nullable(number)(get('diffPct')), within: boolean(get('within')),
  verdict: string(get('verdict')), decision: nullable(string)(get('decision')), reason: nullable(string)(get('reason')), by: string(get('by')),
}));
const weighbridgeSummary = (v: unknown) => fields(v, (get) => ({
  weighed: number(get('weighed')), within: number(get('within')), outside: number(get('outside')),
  avgAbsPct: number(get('avgAbsPct')), tolerancePct: number(get('tolerancePct')),
}));
export type WeighbridgeRow = ReturnType<typeof weighbridgeRow>;
export type WeighbridgeSummary = ReturnType<typeof weighbridgeSummary>;
export const parseWeighbridge = (v: unknown) => fields(v, (get) => ({
  rows: list(weighbridgeRow)(get('rows')), summary: weighbridgeSummary(get('summary')), generatedAt: string(get('generatedAt')),
}));

const userRow = (v: unknown) => fields(v, (get) => ({
  username: string(get('username')), role: string(get('role')), name: localized(get('name')),
  phone: nullable(string)(get('phone')), lastLoginAt: nullable(string)(get('lastLoginAt')),
}));
const capability = (v: unknown) => fields(v, (get) => ({ key: string(get('key')), roles: list(string)(get('roles')) }));
export type UserRow = ReturnType<typeof userRow>;
export type Capability = ReturnType<typeof capability>;
export const parseUsers = (v: unknown) => fields(v, (get) => ({
  users: list(userRow)(get('users')), roles: list(string)(get('roles')), capabilities: list(capability)(get('capabilities')),
}));

const notification = (v: unknown) => fields(v, (get) => ({
  id: string(get('id')), kind: string(get('kind')), ref: string(get('ref')), bookingId: string(get('bookingId')),
  at: string(get('at')), read: boolean(get('read')),
}));
export type NotificationRow = ReturnType<typeof notification>;
export const parseNotifications = (v: unknown) => fields(v, (get) => ({ rows: list(notification)(get('rows')), unread: number(get('unread')) }));
