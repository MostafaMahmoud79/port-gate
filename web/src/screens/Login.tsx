import { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Moon, Sun, Truck, UserRound } from 'lucide-react';
import { RevealButton } from '../components/RevealButton';
import { api, ApiError, User, Lang } from '../api';
import { useMeta } from '../components/ui';
import { initialTheme, toggleTheme, type Theme } from '../theme';

type T = (k: string, v?: Record<string, string | number>) => string;

const ACCOUNTS: { email: string; role: 'manager' | 'supervisor' | 'clerk' | 'accountant' }[] = [
  { email: 'manager@yard.demo', role: 'manager' },
  { email: 'supervisor@yard.demo', role: 'supervisor' },
  { email: 'clerk@yard.demo', role: 'clerk' },
  { email: 'accountant@yard.demo', role: 'accountant' }
];

const PASSWORD = 'yard2026';

/** Signing in: who this is, one line on what it does, one card, one button, and
 *  the demo accounts offered plainly so a stranger can walk in. */
export default function Login({ t, lang, setLang, onLogin }: {
  t: T; lang: Lang; setLang: (l: Lang) => void; onLogin: (u: User) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => initialTheme());

  useMeta({ title: t('login.title') + ' — ' + t('app.name'), description: t('login.sub') });

  useEffect(() => { setError(''); }, [lang]);

  const enter = async (mail: string, pass: string) => {
    setBusy(true);
    setError('');
    try {
      const r = await api.login(mail.trim(), pass);
      onLogin(r.user);
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr?.status === 429 ? t('login.slow') : t('login.failed'));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) { setError(t('login.failed')); return; }
    void enter(email, password);
  };

  const quick = (mail: string) => { setEmail(mail); setPassword(PASSWORD); void enter(mail, PASSWORD); };

  return (
    <main className="pg-login" id="main" tabIndex={-1}>
      <div className="pg-login-wrap">
        <header className="pg-login-hero">
          <img className="pg-login-mark" src="/icon.svg" alt="" width={54} height={54} />
          <h1 className="pg-login-name">{t('app.name')}</h1>
          <p className="pg-login-line">{t('login.line')}</p>
        </header>

        <div className="pg-login-card">
          <div className="pg-login-tools">
            <div className="pg-lang" role="group" aria-label={t('settings.language')}>
              <button type="button" aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
              <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
            </div>
            <button
              type="button"
              className="pg-icon-btn pg-icon-btn-soft"
              aria-label={theme === 'dark' ? t('common.themeLight') : t('common.themeDark')}
              onClick={() => setTheme(toggleTheme(theme))}
            >
              {theme === 'dark' ? <Sun size={16} strokeWidth={2} aria-hidden /> : <Moon size={16} strokeWidth={2} aria-hidden />}
            </button>
          </div>

          <h2 className="pg-login-title">{t('login.title')}</h2>

          <form className="pg-form" onSubmit={submit}>
            <label className="pg-field">
              <span className="pg-label"><UserRound size={13} strokeWidth={2} aria-hidden /> {t('login.email')}</span>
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
              <span className="pg-label"><KeyRound size={13} strokeWidth={2} aria-hidden /> {t('login.password')}</span>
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
            <button className="pg-btn pg-btn-primary pg-btn-block pg-btn-lg" type="submit" disabled={busy}>
              {busy ? t('common.saving') : t('login.submit')}
              <ArrowLeft size={16} strokeWidth={2} aria-hidden />
            </button>
          </form>

          <div className="pg-demo">
            <div className="pg-demo-title">{t('login.accounts')}</div>
            <p className="pg-hint">{t('login.demoHint', { password: PASSWORD })}</p>
            <div className="pg-demo-grid">
              {ACCOUNTS.map((a) => (
                <button key={a.email} type="button" className="pg-demo-chip" disabled={busy} onClick={() => quick(a.email)}>
                  <Truck size={13} strokeWidth={2} aria-hidden />
                  <span>{t('role.' + a.role)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="pg-login-foot">{t('app.demoNote')}</p>
      </div>
    </main>
  );
}
