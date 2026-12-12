import { RevealButton } from '../components/RevealButton';
import { useEffect, useRef, useState } from 'react';
import { api, Lang, Profile, User } from '../api';
import { bi } from '../i18n';
import { useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import type { Theme } from '../theme';

type T = (k: string, v?: Record<string, string | number>) => string;

const KINDS = ['exception_raised', 'exception_decided', 'permit_issued', 'customs_released', 'grace_passed', 'window_missed'];
const SHIFTS = ['morning', 'evening', 'night'];
const GATES = ['G1', 'G2', 'G3'];

export default function ProfileScreen({
  t, lang, setLang, user, theme, onToggleTheme, onSaved
}: { t: T; lang: Lang; setLang: (l: Lang) => void; user: User; theme: Theme; onToggleTheme: () => void; onSaved: (p: Profile) => void }) {
  const [p, setP] = useState<Profile | null>(null);
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const toast = useToast();

  useMeta({ title: t('profile.title') + ' — ' + t('app.name'), description: t('profile.sub') });

  useEffect(() => {
    api.profile().then((r) => setP(r.profile)).catch(() => setMsg({ kind: 'err', text: t('common.error') }));
  }, [t]);

  if (!p) return <div className="pg-empty">{t('common.loading')}</div>;

  const set = (patch: Partial<Profile>) => setP({ ...p, ...patch } as Profile);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const body: Record<string, unknown> = {
        name: p.name,
        phone: p.phone,
        lang: p.lang,
        notify: p.notify
      };
      if (p.role === 'guard') { body.shift = p.shift; body.gate = p.gate; }
      if (p.role === 'manager') { body.graceMinutes = p.graceMinutes; body.hourlyRate = p.hourlyRate; }
      const r = await api.saveProfile(body);
      setP(r.profile);
      setLang(r.profile.lang);
      onSaved(r.profile);
      setMsg({ kind: 'ok', text: t('profile.saved') });
    } catch (e) {
      setMsg({ kind: 'err', text: t('profile.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.uploadAvatar(file);
      setP(r.profile);
      onSaved(r.profile);
      setMsg({ kind: 'ok', text: t('profile.avatarSaved') });
    } catch {
      setMsg({ kind: 'err', text: t('profile.avatarFailed') });
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api.changePassword(current, next);
      setCurrent('');
      setNext('');
      setMsg({ kind: 'ok', text: t('profile.passwordSaved') });
    } catch {
      setMsg({ kind: 'err', text: t('profile.passwordFailed') });
    } finally {
      setBusy(false);
    }
  };

  const resetDemo = async () => {
    setBusy(true);
    try {
      await api.resetDemo();
      toast.push(t('demo.done'));
      setResetOpen(false);
      window.setTimeout(() => window.location.reload(), 700);
    } catch {
      toast.push(t('common.error'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('profile.title')}</h1>
          <p className="pg-page-sub">{t('profile.sub')}</p>
        </div>
      </div>

      {msg && <div className={msg.kind === 'ok' ? 'pg-ok' : 'pg-error'} role="status" style={{ marginBottom: 12 }}>{msg.text}</div>}

      <div className="pg-split">
        <div className="pg-card" style={{ margin: 0 }}>
          <div className="pg-card-head"><h2 className="pg-card-title">{t('profile.identity')}</h2></div>
          <div className="pg-card-body">
            <div className="pg-avatar-row">
              <div className="pg-avatar" aria-hidden>
                {p.avatar ? <img src={p.avatar} alt="" /> : <span>{p.name[lang].slice(0, 1)}</span>}
              </div>
              <div>
                <button type="button" className="pg-btn pg-btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
                  {t('profile.changePhoto')}
                </button>
                <p className="pg-hint">{t('profile.photoHint')}</p>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) upload(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            <label className="pg-field">
              <span className="pg-label">{t('profile.nameAr')}</span>
              <input className="pg-input" value={p.name.ar} onChange={(e) => set({ name: { ...p.name, ar: e.target.value } })} />
            </label>
            <label className="pg-field">
              <span className="pg-label">{t('profile.nameEn')}</span>
              <input className="pg-input" dir="ltr" value={p.name.en} onChange={(e) => set({ name: { ...p.name, en: e.target.value } })} />
            </label>
            <label className="pg-field">
              <span className="pg-label">{t('profile.email')}</span>
              <input className="pg-input" dir="ltr" value={p.email || p.username} readOnly aria-readonly />
            </label>
            <label className="pg-field">
              <span className="pg-label">{t('profile.phone')}</span>
              <input className="pg-input pg-input-mono" dir="ltr" value={p.phone} onChange={(e) => set({ phone: e.target.value })} />
            </label>
            <label className="pg-field">
              <span className="pg-label">{t('profile.role')}</span>
              <input className="pg-input" value={t('role.' + p.role)} readOnly aria-readonly />
            </label>
            <div className="pg-field pg-settings-appearance">
              <span className="pg-label" id="pg-settings-theme-label">{t('theme.label')}</span>
              <button type="button" className="pg-btn" role="switch" aria-checked={theme === 'dark'} aria-labelledby="pg-settings-theme-label" onClick={onToggleTheme}>
                {theme === 'dark' ? t('theme.dark') : t('theme.light')}
              </button>
            </div>
            <label className="pg-field">
              <span className="pg-label">{t('profile.language')}</span>
              <select className="pg-select" value={p.lang} onChange={(e) => { const value = e.target.value; if (value === 'ar' || value === 'en') set({ lang: value }); }}>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 12 }}>
          <div className="pg-card" style={{ margin: 0 }}>
            <div className="pg-card-head"><h2 className="pg-card-title">{t('profile.notify')}</h2></div>
            <div className="pg-card-body">
              {KINDS.map((k) => (
                <label key={k} className="pg-check-row">
                  <input
                    type="checkbox"
                    checked={p.notify[k] !== false}
                    onChange={(e) => set({ notify: { ...p.notify, [k]: e.target.checked } })}
                  />
                  <span>{t('notif.kind.' + k)}</span>
                </label>
              ))}
            </div>
          </div>

          {p.role === 'guard' && (
            <div className="pg-card" style={{ margin: 0 }}>
              <div className="pg-card-head"><h2 className="pg-card-title">{t('profile.shift')}</h2></div>
              <div className="pg-card-body">
                <label className="pg-field">
                  <span className="pg-label">{t('profile.shiftLabel')}</span>
                  <select className="pg-select" value={p.shift || 'morning'} onChange={(e) => set({ shift: e.target.value })}>
                    {SHIFTS.map((s) => <option key={s} value={s}>{t('shift.' + s)}</option>)}
                  </select>
                </label>
                <label className="pg-field">
                  <span className="pg-label">{t('profile.gateLabel')}</span>
                  <select className="pg-select" value={p.gate || 'G1'} onChange={(e) => set({ gate: e.target.value })}>
                    {GATES.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
              </div>
            </div>
          )}

          {p.role === 'manager' && (
            <div className="pg-card" style={{ margin: 0 }}>
              <div className="pg-card-head"><h2 className="pg-card-title">{t('profile.defaults')}</h2></div>
              <div className="pg-card-body">
                <label className="pg-field">
                  <span className="pg-label">{t('profile.grace')}</span>
                  <input
                    className="pg-input pg-input-num" type="number" min={0} max={240}
                    value={p.graceMinutes ?? 30}
                    onChange={(e) => set({ graceMinutes: Number(e.target.value) })}
                  />
                  <span className="pg-hint">{t('profile.graceHint')}</span>
                </label>
                <label className="pg-field">
                  <span className="pg-label">{t('profile.rate')}</span>
                  <input
                    className="pg-input pg-input-num" type="number" min={0} step={25}
                    value={p.hourlyRate ?? 850}
                    onChange={(e) => set({ hourlyRate: Number(e.target.value) })}
                  />
                  <span className="pg-hint">{t('profile.rateHint')}</span>
                </label>
              </div>
            </div>
          )}

          <div className="pg-card" style={{ margin: 0 }}>
            <div className="pg-card-head"><h2 className="pg-card-title">{t('profile.password')}</h2></div>
            <div className="pg-card-body">
              <label className="pg-field">
                <span className="pg-label">{t('profile.currentPassword')}</span>
                <div className="pg-pw">
                  <input className="pg-input" type={showCur ? 'text' : 'password'} autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
                  <RevealButton shown={showCur} onToggle={() => setShowCur((v) => !v)} labelShow={t('pw.show')} labelHide={t('pw.hide')} />
                </div>
              </label>
              <label className="pg-field">
                <span className="pg-label">{t('profile.newPassword')}</span>
                <div className="pg-pw">
                  <input className="pg-input" type={showNew ? 'text' : 'password'} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
                  <RevealButton shown={showNew} onToggle={() => setShowNew((v) => !v)} labelShow={t('pw.show')} labelHide={t('pw.hide')} />
                </div>
              </label>
              <button type="button" className="pg-btn" disabled={busy || !current || next.length < 8} onClick={changePassword}>
                {t('profile.changePassword')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="pg-actions" style={{ marginTop: 16 }}>
        <button type="button" className="pg-btn pg-btn-primary" disabled={busy} onClick={save}>{t('common.save')}</button>
      </div>

      {user.role === 'manager' && (
        <div className="pg-card" style={{ marginTop: 16 }}>
          <div className="pg-card-head">
            <h2 className="pg-card-title">{t('demo.title')}</h2>
          </div>
          <div className="pg-card-body">
            <p className="pg-hint" style={{ marginTop: 0 }}>{t('demo.sub')}</p>
            <button type="button" className="pg-btn pg-btn-danger" onClick={() => setResetOpen(true)}>{t('demo.reset')}</button>
          </div>
        </div>
      )}

      <Dialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title={t('demo.confirmTitle')}
        description={t('demo.confirmBody')}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="pg-btn" onClick={() => setResetOpen(false)}>{t('common.cancel')}</button>
            <button type="button" className="pg-btn pg-btn-danger" data-autofocus disabled={busy} onClick={resetDemo}>
              {busy ? t('common.loading') : t('demo.confirm')}
            </button>
          </>
        }
      >
        <p className="pg-hint" style={{ margin: 0 }}>{t('demo.confirmList')}</p>
      </Dialog>
      <p className="pg-hint">{bi({ ar: 'الاسم يظهر في السجل الزمني مع كل إجراء.', en: 'Your name appears on the audit trail with every action.' }, lang)}</p>
    </>
  );
}
