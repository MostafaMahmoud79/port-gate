import { useEffect, useState } from 'react';
import { api, ApiError, Lang } from '../api';
import { useMeta, useToast } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

type Light = {
  measuredAt: string;
  build: string;
  pages: { path: string; label: string; performance: number; accessibility: number; bestPractices: number; seo: number; lcpMs: number; tbtMs: number; cls: number }[];
};

const SECURITY: { key: string; body: string; code?: string }[] = [
  { key: 'docs.s.token', body: 'docs.s.tokenBody', code: 'HMAC-SHA256 · exp 14d' },
  { key: 'docs.s.pass', body: 'docs.s.passBody', code: 'scrypt · HttpOnly · SameSite=Strict' },
  { key: 'docs.s.roles', body: 'docs.s.rolesBody', code: 'RBAC · 401 / 403' },
  { key: 'docs.s.rate', body: 'docs.s.rateBody', code: '429 · Retry-After' },
  { key: 'docs.s.validation', body: 'docs.s.validationBody', code: '400 / 415 / 409' },
  { key: 'docs.s.headers', body: 'docs.s.headersBody', code: 'CSP · nosniff · HSTS' },
  { key: 'docs.s.upload', body: 'docs.s.uploadBody', code: 'magic bytes · 8 MB' },
  { key: 'docs.s.secrets', body: 'docs.s.secretsBody', code: 'server-only secrets' },
  { key: 'docs.s.audit', body: 'docs.s.auditBody', code: 'SHA-256 hash chain' }
];

export default function Docs({ t, lang, setLang }: { t: T; lang: Lang; setLang: (l: Lang) => void }) {
  const [origin, setOrigin] = useState('');
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [keyState, setKeyState] = useState<'loading' | 'shown' | 'locked'>('loading');
  const [light, setLight] = useState<Light | null>(null);
  const toast = useToast();

  useMeta({ title: t('docs.title') + ' — ' + t('app.name'), description: t('docs.sub') });

  useEffect(() => {
    setOrigin(window.location.origin);
    api.docsConfig()
      .then((r) => { setApiKey(r.apiKey); setKeyState('shown'); })
      .catch((e) => setKeyState(e instanceof ApiError && (e.status === 401 || e.status === 403) ? 'locked' : 'locked'));
    fetch('/lighthouse.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setLight(d))
      .catch(() => setLight(null));
  }, []);

  const sample = 'curl -H "Authorization: Bearer ' + (apiKey || '<key>') + '" \\\n  "' + origin + '/api/v1/trips?since=2026-12-10T00:00:00Z&page=1&pageSize=20"';

  const copy = async () => {
    if (!apiKey) return;
    try {
      await navigator.clipboard.writeText(apiKey);
      toast.push(t('toast.copied'));
    } catch {
      toast.push(t('docs.keyTitle'), 'info');
    }
  };

  return (
    <div className="pg-public">
      <div className="pg-public-bar">
        <div className="pg-brand">
          <div className="pg-mark" aria-hidden>PG</div>
          <div className="pg-brand-text">
            <span className="pg-brand-name">{t('docs.title')}</span>
            <span className="pg-brand-sub">{t('docs.sub')}</span>
          </div>
        </div>
        <div className="pg-lang" role="group" aria-label={t('lang.label')}>
          <button aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
          <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
        </div>
      </div>

      <div className="pg-card">
        <div className="pg-card-body">
          <h1 className="pg-page-title">{t('docs.title')}</h1>
          <p className="pg-page-sub">{t('docs.sub')}</p>

          <h2 className="pg-card-title" style={{ marginTop: 18 }}>{t('docs.keyTitle')}</h2>
          {keyState === 'shown' && apiKey ? (
            <div className="pg-keybox">
              <code dir="ltr">{apiKey}</code>
              <button type="button" className="pg-btn pg-btn-sm" onClick={copy}>{t('toast.copied')}</button>
            </div>
          ) : (
            <p className="pg-hint">{t('docs.keyHidden')}</p>
          )}
          <p className="pg-hint">{t('docs.authBody')}</p>

          <h2 className="pg-card-title" style={{ marginTop: 18 }}>{t('docs.endpoint')}</h2>
          <div className="pg-docs-endpoint"><span className="pg-method">GET</span> <code dir="ltr">/api/v1/trips</code></div>
          <p className="pg-hint">{t('docs.endpointBody')}</p>
          <p className="pg-hint" dir="ltr">Query: since, page, pageSize (max 100) · Rate limit 60/min per key</p>

          <table className="pg-table" style={{ marginTop: 10 }}>
            <caption className="pg-visually-hidden">{t('docs.field')}</caption>
            <thead><tr><th scope="col">{t('docs.field')}</th><th scope="col">{t('docs.type')}</th><th scope="col">{t('docs.desc')}</th></tr></thead>
            <tbody>
              {[
                ['ref', 'string', t('docs.d.ref')],
                ['plate', 'string', t('docs.d.plate')],
                ['container', 'string', t('docs.d.container')],
                ['status', 'enum', t('docs.d.status')],
                ['window_from / window_to', 'ISO date', t('docs.d.window')],
                ['permit_no', 'string | null', t('docs.d.permit')],
                ['reason', 'string | null', t('docs.d.reason')],
                ['waiting_minutes', 'number', t('docs.d.waiting')],
                ['waiting_amount_egp', 'number', t('docs.d.amount')]
              ].map(([f, ty, d]) => (
                <tr key={f}><td className="pg-mono" dir="ltr">{f}</td><td className="pg-muted">{ty}</td><td>{d}</td></tr>
              ))}
            </tbody>
          </table>

          <h2 className="pg-card-title" style={{ marginTop: 18 }}>{t('docs.example')}</h2>
          <pre className="pg-code" dir="ltr">{sample}</pre>

          <h2 className="pg-card-title" style={{ marginTop: 18 }}>{t('docs.public')}</h2>
          <div className="pg-docs-endpoint"><span className="pg-method">GET</span> <code dir="ltr">/api/public/trip/&lt;token&gt;</code></div>
          <div className="pg-docs-endpoint"><span className="pg-method">GET</span> <code dir="ltr">/api/public/trip/&lt;token&gt;/qr.svg</code></div>
          <p className="pg-hint">{t('docs.publicBody')}</p>

          <h2 className="pg-page-title" style={{ marginTop: 26, fontSize: 20 }}>{t('docs.security')}</h2>
          <p className="pg-page-sub">{t('docs.securitySub')}</p>
          <div className="pg-secgrid">
            {SECURITY.map((s) => (
              <div className="pg-secitem" key={s.key}>
                <div className="pg-secitem-head">
                  <h3 className="pg-secitem-title">{t(s.key)}</h3>
                  {s.code && <code className="pg-secitem-code" dir="ltr">{s.code}</code>}
                </div>
                <p className="pg-hint">{t(s.body)}</p>
              </div>
            ))}
          </div>

          <h2 className="pg-page-title" style={{ marginTop: 26, fontSize: 20 }}>{t('docs.perf')}</h2>
          <p className="pg-page-sub">{t('docs.perfSub')}</p>

          {light && (
            <div className="pg-lh">
              <table className="pg-table">
                <caption className="pg-visually-hidden">{t('docs.p.lighthouse')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('docs.p.lighthouse')}</th>
                    <th scope="col">{t('docs.p.score')}</th>
                    <th scope="col">{t('docs.p.a11y')}</th>
                    <th scope="col">{t('docs.p.best')}</th>
                    <th scope="col">{t('docs.p.seo')}</th>
                    <th scope="col">LCP</th>
                    <th scope="col">TBT</th>
                    <th scope="col">CLS</th>
                  </tr>
                </thead>
                <tbody>
                  {light.pages.map((p) => (
                    <tr key={p.path}>
                      <td className="pg-mono" dir="ltr">{p.label}</td>
                      <td className="pg-num pg-strong">{p.performance}</td>
                      <td className="pg-num">{p.accessibility}</td>
                      <td className="pg-num">{p.bestPractices}</td>
                      <td className="pg-num">{p.seo}</td>
                      <td className="pg-num">{Math.round(p.lcpMs)} ms</td>
                      <td className="pg-num">{Math.round(p.tbtMs)} ms</td>
                      <td className="pg-num">{p.cls.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="pg-hint">{t('docs.p.lighthouseBody')} · {light.measuredAt} · {light.build}</p>
            </div>
          )}

          <div className="pg-secgrid" style={{ marginTop: 12 }}>
            <div className="pg-secitem">
              <h3 className="pg-secitem-title">{t('docs.p.paging')}</h3>
              <p className="pg-hint">{t('docs.p.pagingBody')}</p>
            </div>
            <div className="pg-secitem">
              <h3 className="pg-secitem-title">{t('docs.p.indexes')}</h3>
              <p className="pg-hint">{t('docs.p.indexesBody')}</p>
            </div>
            <div className="pg-secitem">
              <h3 className="pg-secitem-title">{t('docs.p.split')}</h3>
              <p className="pg-hint">{t('docs.p.splitBody')}</p>
            </div>
            <div className="pg-secitem">
              <h3 className="pg-secitem-title">{t('docs.seo')}</h3>
              <p className="pg-hint">{t('docs.seoBody')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
