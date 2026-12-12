import { lazy } from 'react';

// Same specifiers as the lazy() calls below, so a prefetch warms the exact chunk
// the screen will ask for.
export const SCREEN_IMPORTS: Record<string, () => Promise<unknown>> = {
  book: () => import('./Book'),
  analytics: () => import('./Analytics'),
  bookings: () => import('./Bookings'),
  checkin: () => import('./CheckIn'),
  exceptions: () => import('./Supervisor'),
  dashboard: () => import('./Dashboard'),
  appointments: () => import('./Appointments'),
  queue: () => import('./Queue'),
  reports: () => import('./Reports'),
  customs: () => import('./Customs'),
  profile: () => import('./Profile'),
  import: () => import('./Import'),
  map: () => import('./Map'),
  audit: () => import('./Audit'),
  registry: () => import('./Registry'),
  weighbridge: () => import('./Weighbridge'),
  users: () => import('./Users')
};

// The sign-in screen is server-rendered, so it is imported eagerly: a lazy
// chunk cannot be adopted during hydration and React falls back to a full
// client render (error #421) on the first paint.
export { default as Login } from './Login';
export const Book = lazy(() => import('./Book'));
export const AnalyticsScreen = lazy(() => import('./Analytics'));
export const Bookings = lazy(() => import('./Bookings'));
export const CheckIn = lazy(() => import('./CheckIn'));
export const Supervisor = lazy(() => import('./Supervisor'));
export const Dashboard = lazy(() => import('./Dashboard'));
export const Appointments = lazy(() => import('./Appointments'));
export const Queue = lazy(() => import('./Queue'));
export const Docs = lazy(() => import('./Docs'));
export const Pass = lazy(() => import('./Pass'));
export const Status = lazy(() => import('./Status'));
export const Statement = lazy(() => import('./Statement'));
export const Reports = lazy(() => import('./Reports'));
export const Audit = lazy(() => import('./Audit'));
export const Registry = lazy(() => import('./Registry'));
export const Weighbridge = lazy(() => import('./Weighbridge'));
export const Users = lazy(() => import('./Users'));
export const NotFound = lazy(() => import('./NotFound'));
export const Now = lazy(() => import('./Now'));
export const Customs = lazy(() => import('./Customs'));
export const Profile = lazy(() => import('./Profile'));
export const Import = lazy(() => import('./Import'));
export const GateMap = lazy(() => import('./Map'));
