import { useEffect, useState } from 'react';
import { RevealButton } from '../components/RevealButton';
import { api, ApiError, User, Lang } from '../api';
import { useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

const ACCOUNTS: { email: string; role: 'manager' | 'supervisor' | 'clerk' | 'accountant' }[] = [
  { email: 'manager@yard.demo', role: 'manager' },
  { email: 'supervisor@yard.demo', role: 'supervisor' },
  { email: 'clerk@yard.demo', role: 'clerk' },
  { email: 'accountant@yard.demo', role: 'accountant' }
];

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
    if (!email || !password) { setError(t('login.failed')); return; }
    setBusy(true);
    setError('');
    try {
      const r = await api.login(email.trim(), password);
      onLogin(r.user);
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr?.status === 429 ? t('common.failed') : t('login.failed'));
    } finally {
      setBusy(false);
    }
  };

  const use = (mail: string) => { setEmail(mail); setPassword('yard2026'); setError(''); };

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
          <div className="pg-lang" role="group" aria-label={t('settings.language')}>
            <button type="button" aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
            <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
          </div>
        </div>

        <div className="pg-login-body">
          <h1 className="pg-page-title">{t('login.title')}</h1>
          <p className="pg-page-sub">{t('login.sub')}</p>

          <form className="pg-form" onSubmit={submit}>
            <label className="pg-field">
              <span className="pg-label">{t('login.email')}</span>
              <input
                className="pg-input pg-input-mono"
                type="email"
                dir="ltr"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="pg-field">
              <span className="pg-label">{t('login.password')}</span>
              <span className="pg-pw">
                <RevealButton
                  shown={showPw}
                  onToggle={() => setShowPw((v) => !v)}
                  labelShow={t('login.show')}
                  labelHide={t('login.hide')}
                />
                <input
                  className="pg-input"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </span>
            </label>
            {error && <p className="pg-error" role="alert">{error}</p>}
            <button className="pg-btn pg-btn-primary pg-btn-block" type="submit" disabled={busy}>
              {busy ? t('common.saving') : t('login.submit')}
            </button>
          </form>

          <div className="pg-demo">
            <div className="pg-demo-title">{t('login.accounts')}</div>
            {ACCOUNTS.map((a) => (
              <button key={a.email} type="button" className="pg-demo-row" onClick={() => use(a.email)}>
                <span className="pg-demo-who">{t('role.' + a.role)}</span>
                <span className="pg-mono">{a.email}</span>
              </button>
            ))}
            <div className="pg-demo-creds pg-mono">yard2026</div>
          </div>
        </div>
      </div>
    </main>
  );
}
