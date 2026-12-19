// The yard's server: sessions, the screens' HTML shell, and the API the screens
// read. The domain itself lives in yard.ts, the money in its storage clock, and
// the endpoints in yard-api.ts.
import express, { type Request, type RequestHandler, type Response, type NextFunction } from 'express';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yard from './yard.ts';
import * as pg from './pg.ts';
import * as audit from './audit.ts';
import { registerYardApi } from './yard-api.ts';
import { hashPassword, verifyPassword, limiter, securityHeaders, sameOriginWrites, V, bad } from './security.ts';
import { currentSession, USERS, findUser, auth, actor, publicUser } from './session.ts';
import type { Bi } from './yard.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/* ---------------- first paint: the sign-in card is server-rendered ---------------- */
type BootData = { lang: 'ar' | 'en'; route: 'login'; user: null; pending: 0 };
let renderShell: ((boot: BootData) => string) | undefined;
try {
  const mod: unknown = await import('../dist-ssr/entry-server.js');
  if (mod && typeof mod === 'object' && 'render' in mod && typeof mod.render === 'function') {
    const render = mod.render;
    renderShell = (boot) => { const html: unknown = render(boot); return typeof html === 'string' ? html : ''; };
  }
} catch { /* the client renders the login when the server bundle is unavailable */ }

const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(securityHeaders({ https: process.env.NODE_ENV === 'production' || process.env.PG_HTTPS === '1' }));
app.use(compression());
app.use((_req, res, next) => {
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  next();
});
app.use(express.json({ limit: '200kb' }));
app.use(sameOriginWrites);

/* Every request runs as the position of the person signed in, and the records
   are read under that position: the database policies decide what comes back. */
app.use((req, _res, next) => {
  const session = currentSession(req);
  const position = session ? pg.POSITION_OF_ROLE[session.role] ?? 'gate_clerk' : 'gate_clerk';
  pg.asPosition(position, () => next());
});
app.use((_req, _res, next) => {
  yard.hydrate().then(() => next()).catch((e: unknown) => {
    console.error('hydrate failed', e instanceof Error ? e.message : e);
    next();
  });
});
app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

registerYardApi(app);

/* ---------------- the signed-in person's own record ---------------- */
type Prefs = { lang: 'ar' | 'en'; notify: boolean };
const PREFS = new Map<string, Prefs>(USERS.map((u) => [u.username, { lang: 'ar', notify: true }]));

const profileOf = (username: string) => {
  const user = findUser(username);
  if (!user) return null;
  const prefs = PREFS.get(user.username) ?? { lang: 'ar', notify: true };
  return {
    username: user.username,
    role: user.role,
    name: user.name,
    title: user.title,
    phone: user.phone,
    lang: prefs.lang,
    notify: prefs.notify
  };
};

app.get('/api/profile', auth('manager', 'supervisor', 'clerk', 'accountant'), (req, res) => {
  const profile = profileOf(actor(req).username);
  if (!profile) return res.status(404).json({ error: 'not_found', message: 'Account not found' });
  res.json({ profile });
});

app.put('/api/profile', auth('manager', 'supervisor', 'clerk', 'accountant'), (req, res) => {
  const user = findUser(actor(req).username);
  if (!user) return res.status(404).json({ error: 'not_found', message: 'Account not found' });
  const body = req.body as Record<string, unknown>;
  const nameAr = V.text(body.nameAr, { min: 2, max: 60 });
  const nameEn = V.text(body.nameEn, { min: 2, max: 60 });
  const phone = V.text(body.phone, { max: 20 });
  const lang = V.oneOf(body.lang, ['ar', 'en'] as const);
  const notify = typeof body.notify === 'boolean' ? body.notify : null;
  if (!nameAr || !nameEn || !lang) return bad(res, 'invalid_profile', 'Name and language are required');
  user.name = { ar: nameAr, en: nameEn };
  user.phone = phone ?? user.phone;
  PREFS.set(user.username, { lang, notify: notify ?? PREFS.get(user.username)?.notify ?? true });
  void audit.append({ actor: user.username, action: 'profile_updated', subject: user.username, detail: { lang } }).catch(() => undefined);
  res.json({ profile: profileOf(user.username) });
});

app.post('/api/profile/password', auth('manager', 'supervisor', 'clerk', 'accountant'), (req, res) => {
  const user = findUser(actor(req).username);
  if (!user) return res.status(404).json({ error: 'not_found', message: 'Account not found' });
  const body = req.body as Record<string, unknown>;
  const current = V.text(body.current, { max: 200 });
  const next = V.text(body.next, { min: 8, max: 200 });
  if (!current || !next) return bad(res, 'invalid_password', 'The new password needs at least 8 characters');
  if (!verifyPassword(current, user.passwordHash)) {
    return res.status(403).json({ error: 'wrong_password', message: 'The current password is wrong' });
  }
  user.passwordHash = hashPassword(next);
  void audit.append({ actor: user.username, action: 'password_changed', subject: user.username, detail: null }).catch(() => undefined);
  res.json({ ok: true });
});

/* ---------------- alerts, for the bell ---------------- */
app.get('/api/notifications', auth('manager', 'supervisor', 'clerk', 'accountant'), limiter({ windowMs: 60_000, max: 300, name: 'notify' }), (req, res) => {
  const list = yard.alerts();
  const items = list.slice(0, 12).map((a) => ({
    id: a.id,
    kind: a.kind,
    containerId: a.containerId,
    number: a.number,
    daysLeft: a.daysLeft,
    amount: a.amount,
    currency: a.currency,
    at: new Date().toISOString()
  }));
  res.json({ items, unread: items.length, counts: { freeEnding: list.filter((a) => a.kind === 'free_days_ending').length, overdue: list.filter((a) => a.kind === 'overdue').length } });
});

/* ---------------- SEO surface ---------------- */
const publicBase = (req: Request): string => {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000');
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0];
  return proto + '://' + host;
};

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send([
    'User-agent: *',
    'Allow: /$',
    'Allow: /login',
    'Disallow: /api/',
    'Disallow: /dashboard',
    'Disallow: /containers',
    'Disallow: /vessels',
    'Disallow: /gate',
    'Disallow: /tariff',
    'Disallow: /people',
    'Disallow: /reports',
    'Disallow: /import',
    'Disallow: /audit',
    'Disallow: /profile',
    'Disallow: /invoice/',
    'Disallow: /c/',
    '',
    'Sitemap: ' + publicBase(req) + '/sitemap.xml'
  ].join('\n'));
});

app.get('/sitemap.xml', (req, res) => {
  const base = publicBase(req);
  res.type('application/xml').send(
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    '<url><loc>' + base + '/</loc><changefreq>weekly</changefreq></url>' +
    '</urlset>'
  );
});

app.get('/lighthouse.json', (req, res) => {
  const file = path.join(__dirname, '..', 'docs', 'lighthouse.json');
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'not_measured', message: 'No Lighthouse run recorded yet' });
  res.setHeader('Cache-Control', 'no-cache');
  res.type('application/json').send(fs.readFileSync(file, 'utf8'));
});

/* ---------------- the HTML shell ---------------- */
const dist = path.join(__dirname, '..', 'dist');
const shellPath = path.join(dist, 'index.html');
let shell = fs.existsSync(shellPath) ? fs.readFileSync(shellPath, 'utf8') : '<!doctype html><html><body><div id="root"></div></body></html>';

try {
  const assetsDir = path.join(dist, 'assets');
  const cssName = fs.readdirSync(assetsDir).find((f) => f.endsWith('.css') && !f.startsWith('theme-dark'));
  if (cssName) {
    const css = fs.readFileSync(path.join(assetsDir, cssName), 'utf8');
    shell = shell.replace(/<link rel="stylesheet"[^>]*>/, '<style>' + css + '</style>');
  }
} catch { /* no build yet */ }

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));

function bootShell({ title, sub, kpis = 0, cards = 0 }: { title: string; sub: string; kpis?: number; cards?: number }) {
  const kpiMarkup = kpis
    ? '<div class="pg-kpis">' + Array.from({ length: kpis }).map(() =>
        '<div class="pg-kpi"><div class="pg-kpi-label">…</div><div class="pg-kpi-value">—</div></div>').join('') + '</div>'
    : '';
  const cardMarkup = cards
    ? Array.from({ length: cards }).map(() =>
        '<div class="pg-card"><div class="pg-card-body"><div class="pg-skel pg-skel-title"></div><div class="pg-skel pg-skel-row"></div><div class="pg-skel pg-skel-row" style="width:72%"></div></div></div>').join('')
    : '';
  return '<div class="pg-shell"><header class="pg-topbar"><div class="pg-topbar-inner">' +
    '<div class="pg-brand"><img class="pg-mark" src="/icon.svg" alt="" width="36" height="36" />' +
    '<div class="pg-brand-text"><span class="pg-brand-name">ساحة</span>' +
    '<span class="pg-brand-sub">إدارة ساحة الحاويات</span></div></div>' +
    '<nav class="pg-nav" aria-hidden="true"></nav><div class="pg-topbar-side"></div>' +
    '</div></header><main class="pg-main" id="main">' +
    '<div class="pg-page-head"><div><h1 class="pg-page-title">' + esc(title) + '</h1>' +
    '<p class="pg-page-sub">' + esc(sub || '') + '</p></div></div>' +
    kpiMarkup + cardMarkup + '</main></div>';
}

const META: Record<string, { title: string; desc: string }> = {
  '/': { title: 'ساحة — إدارة ساحة الحاويات', desc: 'ساحة حاويات: المراكب والبيانات، ملف كل حاوية، ساعة التخزين والتعريفة، البوابة والإفراج، فواتير عربية، والأفراد.' },
  '/login': { title: 'ساحة — تسجيل الدخول', desc: 'تسجيل دخول مدير التشغيل والمشرف وموظف البوابة والمحاسب.' },
  '/dashboard': { title: 'ساحة — لوحة الساحة', desc: 'أرقام الساحة النهاردة: الحاويات، الإشغال، الفلوس اللي بتتحسب، والتنبيهات.' },
  '/map': { title: 'ساحة — خريطة الساحة', desc: 'الساحة مرسومة: البحر والرصيف والمراكب الراسية، والبلوكات وإشغالها، والشاسيهات اللي بتتحرك.' },
  '/containers': { title: 'ساحة — ملفات الحاويات', desc: 'كل حاوية في الساحة: حالتها ومكانها وأيام التخزين والمستحق.' },
  '/vessels': { title: 'ساحة — المراكب', desc: 'المراكب الواصلة، بياناتها، وخدمات المركب وفاتورته.' },
  '/gate': { title: 'ساحة — البوابة', desc: 'خروج الحاوية من البوابة: مين استلم، حالة الحاوية، وإذن التسليم.' },
  '/tariff': { title: 'ساحة — التعريفة', desc: 'تعريفة التخزين: الأيام المجانية، سعر اليوم للـ20 والـ40، ومضاعفات الخطر والخارج المقاس.' },
  '/warehouses': { title: 'ساحة — المخازن', desc: 'المخازن ومساحتها وسعتها، والمسؤول عنها، والبضاعة اللي جواها وحركتها.' },
  '/people': { title: 'ساحة — الأفراد', desc: 'دليل أفراد الساحة بكل الوظائف، صلاحياتها، وإنتاجية كل واحد النهاردة.' },
  '/money': { title: 'ساحة — الفلوس', desc: 'الفواتير والتحصيل والأرصدة وأعمار الدين، كل جنيه على سطر باسم اللي عمله.' },
  '/reports': { title: 'ساحة — التقارير', desc: 'حاويات راكدة، حاويات متأخرة، إشغال الساحة، وإنتاجية الأفراد.' },
  '/import': { title: 'ساحة — استيراد البيان', desc: 'استيراد بيان المركب من إكسل مع مراجعة كل صف قبل الحفظ.' },
  '/yard': { title: 'ساحة — الساحة', desc: 'كل بلوك وصف ودور، والحاويات اللي واقفة فيه، والإشغال.' },
  '/settings': { title: 'ساحة — الإعدادات', desc: 'تعريفة التخزين وحسابك ولغة الأبليكيشن.' },
  '/audit': { title: 'ساحة — سجل الحركة', desc: 'سجل مربوط بالهاش لكل حركة على الحاويات والمراكب والتعريفة.' },
  '/profile': { title: 'ساحة — الحساب', desc: 'بياناتك وإعدادات اللغة والمظهر.' }
};

// The link-preview card. Its name is versioned on purpose: WhatsApp, Telegram
// and iMessage keep the first card they fetched for a URL, so a new file name is
// how the preview is made to refresh.
const OG_IMAGE = '/og-saha-v2.png';

function pageShell({ title, description, robots = 'noindex, nofollow', canonicalPath = '/', base = '', boot = null, lang = 'ar', bootData = null, nonce = '' }: { title: string; description: string; robots?: string; canonicalPath?: string; base?: string; boot?: string | null; lang?: string; bootData?: BootData | null; nonce?: string }) {
  const tags = [
    '<meta name="description" content="' + esc(description) + '" />',
    '<meta name="robots" content="' + robots + '" />',
    '<link rel="canonical" href="' + esc(base + canonicalPath) + '" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Saha Yard" />',
    '<meta property="og:title" content="' + esc(title) + '" />',
    '<meta property="og:description" content="' + esc(description) + '" />',
    '<meta property="og:url" content="' + esc(base + canonicalPath) + '" />',
    '<meta property="og:image" content="' + esc(base + OG_IMAGE) + '" />',
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="ساحة — إدارة ساحة الحاويات" />',
    '<meta property="og:locale" content="ar_EG" />',
    '<meta property="og:locale:alternate" content="en_US" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:title" content="' + esc(title) + '" />',
    '<meta name="twitter:description" content="' + esc(description) + '" />',
    '<meta name="twitter:image" content="' + esc(base + OG_IMAGE) + '" />',
    '<meta name="twitter:image:alt" content="ساحة — إدارة ساحة الحاويات" />',
    '<meta name="theme-color" content="#0b3a66" />'
  ].join('\n    ');
  return shell
    .replace(/<html[^>]*>/, '<html lang="' + lang + '" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '">')
    .replace(/<title>[\s\S]*?<\/title>/, '<title>' + esc(title) + '</title>')
    .replace(/<meta name="description"[^>]*>\s*/, '')
    .replace('<!--PG_META-->', tags +
      '<script nonce="' + nonce + '">(function(){try{var t=localStorage.getItem("pg_theme");' +
      'if(t!=="dark"&&t!=="light"){t=(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";}' +
      'document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}catch(e){}})();</script>')
    .replace('<div id="root"></div>', '<div id="root">' + (boot || '') + '</div>')
    .replace('</head>', '<script nonce="' + nonce + '">(function(){' +
      'var done=false;' +
      'function mark(){done=true;try{sessionStorage.removeItem("pg-heal");}catch(e){}}' +
      'window.addEventListener("pg:hydrated",mark);' +
      'window.addEventListener("error",function(e){if(e&&e.target&&e.target.tagName==="SCRIPT")retry();},true);' +
      'function retry(){if(done)return;try{if(sessionStorage.getItem("pg-heal")==="1")return;sessionStorage.setItem("pg-heal","1");}catch(e){}' +
      'var u=location.pathname+location.search;location.replace(u+(u.indexOf("?")<0?"?":"&")+"v="+Date.now());}' +
      'setTimeout(function(){if(!done&&!document.querySelector("#root[data-hydrated]"))retry();},6000);' +
      '})();</script>' +
      (bootData ? '<script nonce="' + nonce + '">window.__BOOT__=' + JSON.stringify(bootData).replace(/</g, '\\u003c') + '</script>' : '') +
      '</head>');
}

const APP_PATHS = new Set(['/', '/login', '/dashboard', '/map', '/containers', '/warehouses', '/vessels', '/gate', '/yard', '/people', '/reports', '/import', '/money', '/audit', '/settings', '/shift', '/repairs', '/portal', '/alerts', '/plan']);

app.use(express.static(dist, {
  index: false,
  setHeaders(res, filePath) {
    if (/\/assets\//.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    else if (/\/fonts\//.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    else if (/\/(sw\.js|manifest\.webmanifest|offline\.html)$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
    else res.setHeader('Cache-Control', 'public, max-age=3600');
  }
}));

const NOT_FOUND_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>404 — الصفحة مش موجودة | Page not found</title>
<style>body{font-family:system-ui,sans-serif;background:#f4f6f9;color:#0f2b46;margin:0;display:grid;place-items:center;min-height:100vh}
main{background:#fff;border:1px solid #dde3ea;border-radius:14px;padding:32px 36px;max-width:520px;text-align:center}
h1{margin:0 0 8px;font-size:22px}p{margin:6px 0;color:#5a6b7d;line-height:1.6}
a{display:inline-block;margin-top:14px;color:#1b6fb3;text-decoration:none;font-weight:600}
.dir-en{direction:ltr}</style></head><body><main>
<h1>404 — الصفحة مش موجودة</h1>
<p>الرابط اللي فتحته مش موجود أو اتغيّر.</p>
<p class="dir-en">The page you opened does not exist or has moved.</p>
<a href="/">الرئيسية · Home</a></main></body></html>`;

const SHELLS: Record<string, () => string> = {
  '/dashboard': () => bootShell({ title: 'لوحة الساحة', sub: 'أرقام الساحة من نفس السجلات', kpis: 6, cards: 2 }),
  '/containers': () => bootShell({ title: 'الحاويات', sub: 'كل حاوية ومكانها وأيامها', cards: 1 }),
  '/vessels': () => bootShell({ title: 'المراكب', sub: 'الواصل والبيانات وخدمات المركب', cards: 2 }),
  '/gate': () => bootShell({ title: 'البوابة', sub: 'خروج الحاوية وإذن التسليم', cards: 2 })
};

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  const p = req.path.replace(/\/+$/, '') || '/';

  // The page a container's QR opens: no session, just the box.
  const cardMatch = p.match(/^\/c\/([A-Za-z0-9_.-]{20,400})$/);
  if (cardMatch) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).type('html').send(pageShell({
      title: 'بطاقة حاوية — ساحة',
      description: 'حالة الحاوية ومكانها في الساحة.',
      canonicalPath: p,
      base: publicBase(req),
      nonce: res.locals.cspNonce || ''
    }));
  }

  const invoiceMatch = p.match(/^\/invoice\/([A-Za-z0-9_-]{2,40})$/);
  const containerMatch = p.match(/^\/containers\/([A-Za-z0-9_-]{2,40})$/);
  const vesselMatch = p.match(/^\/vessels\/([A-Za-z0-9_-]{2,40})$/);
  const warehouseMatch = p.match(/^\/warehouses\/([A-Za-z0-9_-]{2,40})$/);
  const moneyMatch = p.match(/^\/money\/([A-Za-z0-9_.-]{2,60})$/);

  if (APP_PATHS.has(p) || invoiceMatch || containerMatch || vesselMatch || warehouseMatch || moneyMatch) {
    const key = APP_PATHS.has(p) ? p : invoiceMatch ? '/containers' : containerMatch ? '/containers' : vesselMatch ? '/vessels' : moneyMatch ? '/money' : '/warehouses';
    const m = META[key] ?? META['/dashboard'];
    if (!m) return next();
    let boot = SHELLS[key]?.() ?? bootShell({ title: m.title, sub: '', cards: 1 });
    let bootData: BootData | null = null;
    const langMatch = /(?:^|;\s*)pg_lang=(ar|en)/.exec(req.headers.cookie || '');
    const lang = langMatch?.[1] === 'en' ? 'en' : 'ar';
    const session = currentSession(req);
    if (renderShell && !session && (p === '/login' || p === '/')) {
      bootData = { lang, route: 'login', user: null, pending: 0 };
      try { boot = renderShell(bootData); } catch { bootData = null; }
    }
    res.setHeader('X-Robots-Tag', p === '/login' || p === '/' ? 'index, follow' : 'noindex, nofollow');
    return res.type('html').send(pageShell({
      title: m.title,
      description: m.desc,
      robots: p === '/login' || p === '/' ? 'index, follow' : 'noindex, nofollow',
      canonicalPath: p,
      base: publicBase(req),
      boot,
      lang: bootData ? bootData.lang : lang,
      bootData,
      nonce: res.locals.cspNonce || ''
    }));
  }

  res.status(404).type('html').send(NOT_FOUND_HTML);
});

/* ---------------- API 404 + error handler ---------------- */
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'unknown_endpoint', message: 'No such API endpoint' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const type = err && typeof err === 'object' ? Object.getOwnPropertyDescriptor(err, 'type')?.value : undefined;
  if (type === 'entity.too.large') {
    return res.status(413).json({ error: 'payload_too_large', message: 'Request body is too large' });
  }
  if (err instanceof SyntaxError) {
    return res.status(400).json({ error: 'invalid_json', message: 'Request body is not valid JSON' });
  }
  console.error('unhandled', err instanceof Error ? err.message : 'Unknown error');
  res.status(500).json({ error: 'server_error', message: 'Something went wrong on our side' });
});

export default app;

// The trail's writer is installed on every runtime, the deployed function
// included. A serverless instance that only kept its entries in memory dropped
// them the moment it answered: the invoice and the receipt were stored, and the
// line that says who did it was gone. Only the listener is local-only.
yard.auditSink();

if (!process.env.VERCEL) {
  void Promise.all([yard.hydrate(true), yard.hydrateAudit()]).then(() =>
    app.listen(PORT, () => console.log('saha yard on http://localhost:' + PORT)));
}

export type { Bi };
