import type { Lang } from './api';

// Only the public login shell is currently rendered from this boot payload.
// Do not treat unrecognized injected data as a session.
export type Boot = { lang: Lang; route: 'login'; user: null; pending: 0 };

export function parseBoot(value: unknown): Boot | null {
  if (!value || typeof value !== 'object') return null;
  if (!('lang' in value) || (value.lang !== 'ar' && value.lang !== 'en')) return null;
  if (!('route' in value) || value.route !== 'login') return null;
  if (!('user' in value) || value.user !== null || !('pending' in value) || value.pending !== 0) return null;
  return { lang: value.lang, route: 'login', user: null, pending: 0 };
}
