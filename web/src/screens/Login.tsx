import { useEffect, useState } from 'react';
import { RevealButton } from '../components/RevealButton';
import { api, ApiError, User, Lang } from '../api';
import { useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Login({ t, lang, setLang, onLogin }: {
  t: T; lang: Lang; setLang: (l: Lang) => void; onLogin: (u: User) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useMeta({ title: t('login.title') + ' — ' + t('app.name'), description: t('login.sub') });

  useEffect(() => { setError(''); }, [lang]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) { setError(t('login.required')); return; }
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim())) { setError(t('login.emailInvalid')); return; }
    setBusy(true);
    setError('');
    try {
      const r = await api.login(email.trim(), password);
      onLogin(r.user);
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr?.status === 429) {
        const minutes = Math.max(1, Math.ceil((apiErr.retryAfter || 300) / 60));
        setError(t('login.rateLimited', { n: minutes }));
      } else if (apiErr?.code === 'invalid_email') {
        setError(t('login.emailInvalid'));
      } else {
        setError(t('login.error'));
      }
    } finally {
      setBusy(false);
    }
  };

  const use = (mail: string) => { setEmail(mail); setPassword('gate2026'); setError(''); };

  return (
    <main className="pg-login" id="main" tabIndex={-1}>
      <div className="pg-login-card">
        <div className="pg-login-head">
          <img className="pg-mark" src="/icon.svg" alt="" width={36} height={36} />
          <div className="pg-brand-text">
            <span className="pg-brand-name">{t('app.name')}</span>
            <span className="pg-brand-sub">{t('app.sub')}</span>
          </div>
          <span style={{ flex: 1 }} />
          <div className="pg-lang" role="group" aria-label={t('lang.label')}>
            <button type="button" aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
            <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
          </div>
        </div>
        <form className="pg-login-body" onSubmit={submit} noValidate>
          <div>
            <h1 className="pg-page-title">{t('login.title')}</h1>
            <p className="pg-page-sub">{t('login.sub')}</p>
          </div>

          <div className="pg-field">
            <label className="pg-label" htmlFor="u">{t('login.user')}</label>
            <input
              id="u"
              className="pg-input"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              dir="ltr"
              value={email}
              autoComplete="email"
              placeholder="guard@portgate.demo"
              autoFocus
              required
              aria-required="true"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'login-error' : undefined}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="pg-field">
            <label className="pg-label" htmlFor="p">{t('login.pass')}</label>
            <div className="pg-pw">
            <input
              id="p"
              className="pg-input pg-input-mono"
              type={showPw ? 'text' : 'password'}
              value={password}
              autoComplete="current-password"
              required
              aria-required="true"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'login-error' : undefined}
              onChange={(e) => setPassword(e.target.value)}
            />
            <RevealButton shown={showPw} onToggle={() => setShowPw((v) => !v)} labelShow={t('pw.show')} labelHide={t('pw.hide')} />
            </div>
          </div>

          <div id="login-error" role="alert" aria-live="assertive">
            {error && <div className="pg-error">{error}</div>}
          </div>

          <button className="pg-btn pg-btn-primary pg-btn-block" type="submit" disabled={busy}>
            {busy ? t('common.loading') : t('login.submit')}
          </button>

          <div className="pg-demo">
            <div className="pg-demo-title">{t('login.demo')}</div>
            {(['guard', 'supervisor', 'manager', 'carrier'] as const).map((role) => (
              <div className="pg-demo-row" key={role}>
                <span className="pg-demo-who">
                  <span>{t('role.' + role)}</span>
                  <span className="pg-demo-creds"><code>{role}@portgate.demo</code><code>gate2026</code></span>
                </span>
                <button type="button" className="pg-demo-use" onClick={() => use(role + '@portgate.demo')} disabled={busy}>
                  {t('login.submit')}
                </button>
              </div>
            ))}
          </div>
        </form>
      </div>
    </main>
  );
}
