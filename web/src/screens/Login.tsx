import { useEffect, useState } from 'react';
import { RevealButton } from '../components/RevealButton';
import { api, ApiError, User, Lang } from '../api';
import { useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Login({ t, lang, setLang, onLogin }: {
  t: T; lang: Lang; setLang: (l: Lang) => void; onLogin: (u: User) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useMeta({ title: t('login.title') + ' — ' + t('app.name'), description: t('login.sub') });

  useEffect(() => { setError(''); }, [lang]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) { setError(t('login.required')); return; }
    setBusy(true);
    setError('');
    try {
      const r = await api.login(username, password);
      onLogin(r.user);
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr?.status === 429) {
        const minutes = Math.max(1, Math.ceil((apiErr.retryAfter || 300) / 60));
        setError(t('login.rateLimited', { n: minutes }));
      } else {
        setError(t('login.error'));
      }
    } finally {
      setBusy(false);
    }
  };

  const use = (u: string) => { setUsername(u); setPassword('gate2026'); setError(''); };

  return (
    <div className="pg-login">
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
              className="pg-input pg-input-mono"
              value={username}
              autoComplete="username"
              autoFocus
              required
              aria-required="true"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'login-error' : undefined}
              onChange={(e) => setUsername(e.target.value)}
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
            {(['guard', 'supervisor', 'manager'] as const).map((role) => (
              <div className="pg-demo-row" key={role}>
                <span>{t('role.' + role)} <code>{role} / gate2026</code></span>
                <button type="button" className="pg-demo-use" onClick={() => use(role)} disabled={busy}>
                  {t('login.submit')}
                </button>
              </div>
            ))}
          </div>
        </form>
      </div>
    </div>
  );
}
