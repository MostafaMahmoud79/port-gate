// Accounts, sessions and what a role may do. Sessions are stateless signed
// cookies, so a cold start or a second instance reads the same session without
// a shared store.
import crypto from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { hashPassword, verifyPassword, signToken, verifyToken } from './security.ts';
import type { Bi, Role } from './yard.ts';

export type User = {
  username: string;
  role: Role;
  name: Bi;
  title: Bi;
  phone: string;
  passwordHash: string;
};

const PASSWORD = (key: string, fallback: string) => process.env[key] || fallback;

const SEEDS: Array<{ username: string; role: Role; name: Bi; title: Bi; password: string }> = [
  { username: 'manager@yard.demo', role: 'manager', name: { ar: 'محمود عبد العال', en: 'Mahmoud Abdel Aal' }, title: { ar: 'مدير التشغيل', en: 'Operations manager' }, password: PASSWORD('PG_MANAGER_PASSWORD', 'yard2026') },
  { username: 'supervisor@yard.demo', role: 'supervisor', name: { ar: 'هشام فتحي', en: 'Hesham Fathy' }, title: { ar: 'مشرف الوردية', en: 'Shift supervisor' }, password: PASSWORD('PG_SUPERVISOR_PASSWORD', 'yard2026') },
  { username: 'clerk@yard.demo', role: 'clerk', name: { ar: 'عمرو حسن', en: 'Amr Hassan' }, title: { ar: 'موظف البوابة', en: 'Gate clerk' }, password: PASSWORD('PG_CLERK_PASSWORD', 'yard2026') },
  { username: 'accountant@yard.demo', role: 'accountant', name: { ar: 'منى رشدي', en: 'Mona Roshdy' }, title: { ar: 'محاسب الساحة', en: 'Yard accountant' }, password: PASSWORD('PG_ACCOUNTANT_PASSWORD', 'yard2026') }
];

export const USERS: User[] = SEEDS.map((s) => ({
  username: s.username,
  role: s.role,
  name: s.name,
  title: s.title,
  phone: '01000000000',
  passwordHash: hashPassword(s.password)
}));

const LOGIN_DUMMY_HASH = hashPassword(crypto.randomBytes(24).toString('hex'));

export const findUser = (email: unknown): User | null =>
  USERS.find((u) => u.username === String(email || '').trim().toLowerCase()) ?? null;

export function checkPassword(email: unknown, password: unknown): User | null {
  const user = findUser(email);
  const ok = verifyPassword(String(password || ''), user ? user.passwordHash : LOGIN_DUMMY_HASH);
  return user && ok ? user : null;
}

export const publicUser = (u: User) => ({ username: u.username, role: u.role, name: u.name, title: u.title });

/* ---------------- what each role may do ---------------- */
// The account's role is the hard gate on every write. A position (tally clerk,
// gate clerk, accountant) says who did the move; the role says what the person
// signed in may change.
export const ROLE_CAPS: Record<Role, readonly string[]> = {
  manager: ['*'],
  supervisor: ['container.release', 'container.move', 'container.gate_out', 'invoice.issue', 'reports.view', 'vessel.register', 'vessel.services', 'staff.edit', 'warehouse.move'],
  clerk: ['container.receive', 'container.gate_in', 'container.gate_out', 'container.move', 'container.place', 'container.discharge', 'container.inspect', 'vessel.register', 'vessel.services', 'warehouse.move'],
  accountant: ['invoice.view', 'reports.view']
};

export function can(role: Role, cap: string): boolean {
  const caps = ROLE_CAPS[role];
  return caps.includes('*') || caps.includes(cap);
}

/* ---------------- sessions ---------------- */
export const SESSION_TTL_SECONDS = 8 * 3600;

const TOKEN_SECRET = (() => {
  if (process.env.PG_TOKEN_SECRET) return process.env.PG_TOKEN_SECRET;
  // A per-boot secret is enough for the demo: the cookie lives one shift and a
  // restart signs everyone out rather than accepting an unverifiable token.
  return crypto.randomBytes(32).toString('base64url');
})();

export type Session = { username: string; role: Role; name: Bi };

export function createSession(user: User): string {
  return signToken({ u: user.username, r: user.role, n: user.name, k: 'session' }, TOKEN_SECRET, SESSION_TTL_SECONDS);
}

export function sessionCookie(req: Request, id: string, maxAgeSeconds: number): string {
  const https = req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0] === 'https';
  return [
    'pg_session=' + id,
    'HttpOnly',
    'Path=/',
    'SameSite=Strict',
    'Max-Age=' + maxAgeSeconds,
    https ? 'Secure' : null
  ].filter(Boolean).join('; ');
}

function parseCookies(header = ''): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export function currentSession(req: Request): Session | null {
  const token = parseCookies(req.headers.cookie || '').pg_session;
  if (!token) return null;
  const body = verifyToken(token, TOKEN_SECRET);
  if (!body || body.k !== 'session' || typeof body.u !== 'string') return null;
  const user = findUser(body.u);
  if (!user) return null;
  return { username: user.username, role: user.role, name: user.name };
}

export function actor(req: Request): Session {
  return currentSession(req) ?? { username: 'guest', role: 'clerk', name: { ar: 'زائر', en: 'Guest' } };
}

/** Route guard: signed in, and one of the roles named. */
export function auth(...roles: Role[]): RequestHandler {
  return (req, res, next) => {
    const session = currentSession(req);
    if (!session) return res.status(401).json({ error: 'unauthenticated', message: 'Sign in first' });
    if (roles.length && !roles.includes(session.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'This account cannot do that' });
    }
    next();
  };
}

/** Route guard: signed in with the capability the action needs. */
export function permit(cap: string): RequestHandler {
  return (req, res, next) => {
    const session = currentSession(req);
    if (!session) return res.status(401).json({ error: 'unauthenticated', message: 'Sign in first' });
    if (!can(session.role, cap)) {
      return res.status(403).json({ error: 'forbidden', message: 'This account cannot do that', cap });
    }
    next();
  };
}

/** Signed link for a page that carries no session, such as a container QR. */
export function signedToken(payload: Record<string, unknown>, ttlSeconds: number): string {
  return signToken(payload, TOKEN_SECRET, ttlSeconds);
}

export function readSignedToken(token: unknown) {
  return verifyToken(token, TOKEN_SECRET);
}
