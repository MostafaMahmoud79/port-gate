// The server render loads every screen eagerly, so there is nothing to prefetch.
export const SCREEN_IMPORTS: Record<string, () => Promise<unknown>> = {};

export { default as Login } from './Login';
export { default as Book } from './Book';
export { default as AnalyticsScreen } from './Analytics';
export { default as Bookings } from './Bookings';
export { default as CheckIn } from './CheckIn';
export { default as Supervisor } from './Supervisor';
export { default as Dashboard } from './Dashboard';
export { default as Appointments } from './Appointments';
export { default as Queue } from './Queue';
export { default as Docs } from './Docs';
export { default as Pass } from './Pass';
export { default as Status } from './Status';
export { default as Statement } from './Statement';
export { default as Reports } from './Reports';
export { default as NotFound } from './NotFound';
export { default as Now } from './Now';
export { default as Customs } from './Customs';
export { default as Profile } from './Profile';
export { default as Import } from './Import';
export { default as GateMap } from './Map';
export { default as Audit } from './Audit';
export { default as Registry } from './Registry';
export { default as Weighbridge } from './Weighbridge';
export { default as Users } from './Users';
