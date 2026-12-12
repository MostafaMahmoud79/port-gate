// Security primitives: password KDF, signed tokens, content sniffing, rate limits, headers.
import crypto from 'node:crypto';
import type { Request, Response, NextFunction, RequestHandler } from 'express';

/* ---------- password hashing (scrypt, a real KDF) ---------- */
const KDF = { N: 16384, r: 8, p: 1, keylen: 32 };

export function hashPassword(password: string, salt = crypto.randomBytes(16)) {
  const hash = crypto.scryptSync(String(password), salt, KDF.keylen, { N: KDF.N, r: KDF.r, p: KDF.p });
  return ['scrypt', KDF.N, KDF.r, KDF.p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

export function verifyPassword(password: string, stored: string) {
  try {
    const [alg, N, r, p, saltB64, hashB64] = String(stored).split('$');
    if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
    const expected = Buffer.from(hashB64, 'base64url');
    const actual = crypto.scryptSync(String(password), Buffer.from(saltB64, 'base64url'), expected.length, {
      N: Number(N), r: Number(r), p: Number(p)
    });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/* ---------- signed, expiring public links ---------- */
export function signToken(payload: Record<string, unknown>, secret: string, ttlSeconds: number) {
  const body = {
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    jti: crypto.randomBytes(9).toString('base64url')
  };
  const data = Buffer.from(JSON.stringify(body)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update('v1.' + data).digest('base64url');
  return 'v1.' + data + '.' + sig;
}

export function verifyToken(token: unknown, secret: string) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const [version, data, sig] = parts;
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(version + '.' + data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let body: unknown;
  try { body = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')); } catch { return null; }
  if (!body || typeof body !== 'object' || !('exp' in body) || typeof body.exp !== 'number' || !Number.isFinite(body.exp) || body.exp * 1000 <= Date.now()) return null;
  const pick = (key: string): unknown => Object.getOwnPropertyDescriptor(body, key)?.value;
  return { exp: body.exp, k: pick('k'), r: pick('r'), c: pick('c'), sub: pick('sub'), role: pick('role'), jti: pick('jti'), iat: pick('iat'), u: pick('u') };
}

/* ---------- uploads: identify the file by its bytes, not its name ---------- */
export const ALLOWED_UPLOADS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf'
};

export function sniffType(buf: Buffer | null | undefined) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  return null;
}

export function safeFilename(name: unknown, fallback = 'file') {
  const base = String(name || '')
    .split(/[\\/]/).pop()
    ?.replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"|?*]/g, '')
    .trim()
    .slice(0, 120);
  return base || fallback;
}

/* ---------- rate limiting (fixed window, per process) ---------- */
export function limiter({ windowMs, max, name = 'rl', by = (req) => req.ip }: {windowMs: number; max: number; name?: string; by?: (req: Request) => string | undefined}): RequestHandler {
  const buckets = new Map<string, { count: number; reset: number }>();
  return function rateLimit(req, res, next) {
    const now = Date.now();
    const key = name + ':' + by(req);
    let rec = buckets.get(key);
    if (!rec || now >= rec.reset) {
      rec = { count: 0, reset: now + windowMs };
      buckets.set(key, rec);
    }
    rec.count += 1;
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (now >= v.reset) buckets.delete(k);
    }
    const remaining = Math.max(0, max - rec.count);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil((rec.reset - now) / 1000)));
    if (rec.count > max) {
      const retry = Math.ceil((rec.reset - now) / 1000);
      res.setHeader('Retry-After', String(retry));
      return res.status(429).json({ error: 'rate_limited', message: 'Too many requests', retryAfter: retry });
    }
    next();
  };
}

/* ---------- security headers ---------- */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "manifest-src 'self'"
].join('; ');

export function securityHeaders({ https = false } = {}): RequestHandler {
  return (req, res, next) => {
    // Per-request nonce for the boot payload the server inlines into the shell.
    const nonce = crypto.randomBytes(16).toString('base64');
    res.locals.cspNonce = nonce;
    res.setHeader('Content-Security-Policy', CSP.replace("script-src 'self'", "script-src 'self' 'nonce-" + nonce + "'"));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    // The gate scans container labels with the camera, so the page itself may ask
    // for it; nothing else in the app uses the microphone.
    res.setHeader('Permissions-Policy', 'geolocation=(self), microphone=(), camera=(self), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    if (https) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  };
}

/* ---------- cross-site request guard for state-changing calls ---------- */
export function sameOriginWrites(req: Request, res: Response, next: NextFunction) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    let host = null;
    try { host = new URL(origin).host; } catch { host = null; }
    if (!host || host !== req.headers.host) {
      return res.status(403).json({ error: 'cross_site_blocked', message: 'Cross-site writes are refused' });
    }
    return next();
  }
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') {
    return res.status(403).json({ error: 'cross_site_blocked', message: 'Cross-site writes are refused' });
  }
  next();
}

/* ---------- input validation ---------- */
// A guard on an Arabic keyboard types ٢٢٠٠٠, and a clerk types 22,000: both are
// the same number, so every numeric field reads them as one.
const AR = '٠١٢٣٤٥٦٧٨٩';
const FA = '۰۱۲۳۴۵۶۷۸۹';
export function latinDigits(value: unknown) {
  return String(value ?? '')
    .replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)))
    .replace(/[,\u066c\s]/g, '')
    .trim();
}

export const V = {
  text(value: unknown, { min = 0, max = 200, pattern = null }: { min?: number; max?: number; pattern?: RegExp | null } = {}) {
    if (typeof value !== 'string') return null;
    const s = value.trim();
    if (s.length < min || s.length > max) return null;
    if (pattern && !pattern.test(s)) return null;
    return s;
  },
  int(value: unknown, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}) {
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    const scalar = typeof value === 'string' ? latinDigits(value) : value;
    if (scalar === '') return null;
    const n = Number(scalar);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) return null;
    return n;
  },
  num(value: unknown, { min = -Infinity, max = Infinity } = {}) {
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    const scalar = typeof value === 'string' ? latinDigits(value) : value;
    if (scalar === '') return null;
    const n = Number(scalar);
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return n;
  },
  oneOf<T>(value: unknown, list: readonly T[]): T | null {
    return list.find((item) => item === value) ?? null;
  }
};

export function bad(res: Response, code: string, message: string, extra: Record<string, unknown> = {}) {
  return res.status(400).json({ error: code, message, ...extra });
}
