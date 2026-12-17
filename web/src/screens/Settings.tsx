import { useEffect, useState } from 'react';
import { api, ApiError, type Lang, type Profile, type Tariff, type User } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import { Field, Section } from '../components/bits';
import type { Theme } from '../theme';
import { fmtDateTime, fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Settings({ t, lang, setLang, theme, onToggleTheme, tick, user, onSaved }: {
  t: T; lang: Lang; setLang: (l: Lang) => void; theme: Theme; onToggleTheme: () => void; tick: number; user: User; onSaved: (p: Profile) => void;
}) {
  const tariff = useAsync<{ tariff: Tariff }>(() => api.tariff(), [tick]);
  const profile = useAsync<{ profile: Profile }>(() => api.profile(), []);
  const toast = useToast();
  const canEdit = user.role === 'manager';

  useMeta({ title: t('settings.title') + ' — ' + t('app.name'), description: t('settings.sub') });

  if (tariff.loading && !tariff.data) return <Skeleton rows={4} variant="detail" />;
  if (tariff.error || !tariff.data) return <ErrorState message={t('common.error')} onRetry={tariff.reload} retryLabel={t('common.retry')} />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('settings.title')}</h1>
          <p className="pg-page-sub">{t('settings.sub')}</p>
        </div>
      </div>

      <Section title={t('settings.tariff')} sub={t('tariff.sub')}>
        <TariffForm
          t={t}
          lang={lang}
          tariff={tariff.data.tariff}
          canEdit={canEdit}
          onSaved={() => { tariff.reload(); }}
        />
        <p className="pg-hint">
          {t('tariff.source')}: {tariff.data.tariff.source[lang]} · {t('tariff.updated', {
            at: fmtDateTime(tariff.data.tariff.updatedAt, lang),
            by: tariff.data.tariff.updatedBy
          })}
        </p>
      </Section>

      {profile.data && (
        <Section title={t('settings.account')} sub={t('profile.identity')}>
          <ProfileForm
            t={t}
            lang={lang}
            profile={profile.data.profile}
            onSaved={(p) => { toast.push(t('settings.profileSaved')); onSaved(p); }}
          />
          <PasswordForm t={t} onDone={() => toast.push(t('settings.changed'))} />
        </Section>
      )}

      <Section title={t('settings.language')}>
        <div className="pg-form-2">
          <Field label={t('settings.language')}>
            <div className="pg-lang" role="group" aria-label={t('settings.language')}>
              <button type="button" aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
              <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
            </div>
          </Field>
          <Field label={t('settings.theme')}>
            <button type="button" className="pg-btn pg-btn-sm" onClick={onToggleTheme}>
              {theme === 'dark' ? t('settings.light') : t('settings.dark')}
            </button>
          </Field>
        </div>
      </Section>

      {canEdit && (
        <Section title={t('settings.demo')} sub={t('settings.resetHint')}>
          <button
            type="button"
            className="pg-btn pg-btn-danger"
            onClick={async () => {
              try {
                await api.resetDemo();
                toast.push(t('settings.resetDone'));
                tariff.reload();
              } catch (err) {
                toast.push((err as ApiError)?.message || t('common.failed'), 'error');
              }
            }}
          >
            {t('settings.reset')}
          </button>
        </Section>
      )}
    </>
  );
}

function TariffForm({ t, lang, tariff, canEdit, onSaved }: {
  t: T; lang: Lang; tariff: Tariff; canEdit: boolean; onSaved: () => void;
}) {
  const [freeDays, setFreeDays] = useState(String(tariff.freeDays));
  const [rate20, setRate20] = useState(String(tariff.rate20));
  const [rate40, setRate40] = useState(String(tariff.rate40));
  const [dg, setDg] = useState(String(tariff.dgMultiplier));
  const [oog, setOog] = useState(String(tariff.oogMultiplier));
  const [currency, setCurrency] = useState<'USD' | 'EGP'>(tariff.currency);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    setFreeDays(String(tariff.freeDays));
    setRate20(String(tariff.rate20));
    setRate40(String(tariff.rate40));
    setDg(String(tariff.dgMultiplier));
    setOog(String(tariff.oogMultiplier));
    setCurrency(tariff.currency);
  }, [tariff]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.saveTariff({
        freeDays: Number(freeDays),
        rate20: Number(rate20),
        rate40: Number(rate40),
        dgMultiplier: Number(dg),
        oogMultiplier: Number(oog),
        currency
      });
      toast.push(t('tariff.saved'));
      onSaved();
    } catch (err) {
      toast.push((err as ApiError)?.message || t('common.failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const example = Math.max(0, 12 - Number(freeDays || 0)) * Number(rate40 || 0);

  return (
    <form className="pg-form" onSubmit={(e) => void save(e)}>
      <div className="pg-form-2">
        <Field label={t('tariff.freeDays')}>
          <input className="pg-input pg-input-num" inputMode="numeric" value={freeDays} onChange={(e) => setFreeDays(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field label={t('tariff.currency')}>
          <select className="pg-input" value={currency} onChange={(e) => setCurrency(e.target.value === 'EGP' ? 'EGP' : 'USD')} disabled={!canEdit}>
            <option value="USD">USD</option>
            <option value="EGP">EGP</option>
          </select>
        </Field>
      </div>
      <div className="pg-form-2">
        <Field label={t('tariff.rate20')}>
          <input className="pg-input pg-input-num" inputMode="decimal" value={rate20} onChange={(e) => setRate20(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field label={t('tariff.rate40')}>
          <input className="pg-input pg-input-num" inputMode="decimal" value={rate40} onChange={(e) => setRate40(e.target.value)} disabled={!canEdit} />
        </Field>
      </div>
      <div className="pg-form-2">
        <Field label={t('tariff.dg')}>
          <input className="pg-input pg-input-num" inputMode="decimal" value={dg} onChange={(e) => setDg(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field label={t('tariff.oog')}>
          <input className="pg-input pg-input-num" inputMode="decimal" value={oog} onChange={(e) => setOog(e.target.value)} disabled={!canEdit} />
        </Field>
      </div>
      <p className="pg-hint">{t('tariff.example')}: <strong className="pg-num">{fmtMoney(example, currency)}</strong></p>
      {canEdit
        ? <button className="pg-btn pg-btn-primary" type="submit" disabled={busy}>{busy ? t('common.saving') : t('common.save')}</button>
        : <p className="pg-hint">{t('tariff.locked')}</p>}
    </form>
  );
}

function ProfileForm({ t, lang, profile, onSaved }: { t: T; lang: Lang; profile: Profile; onSaved: (p: Profile) => void }) {
  const [nameAr, setNameAr] = useState(profile.name.ar);
  const [nameEn, setNameEn] = useState(profile.name.en);
  const [phone, setPhone] = useState(profile.phone);
  const [notify, setNotify] = useState(profile.notify);
  const toast = useToast();

  return (
    <form
      className="pg-form"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const res = await api.saveProfile({ nameAr, nameEn, phone, lang, notify });
          onSaved(res.profile);
        } catch (err) {
          toast.push((err as ApiError)?.message || t('common.failed'), 'error');
        }
      }}
    >
      <div className="pg-form-2">
        <Field label={t('profile.nameAr')}><input className="pg-input" value={nameAr} onChange={(e) => setNameAr(e.target.value)} required /></Field>
        <Field label={t('profile.nameEn')}><input className="pg-input" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required /></Field>
      </div>
      <div className="pg-form-2">
        <Field label={t('profile.phone')}><input className="pg-input pg-input-mono" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Field label={t('profile.role')}><input className="pg-input" value={t('role.' + profile.role)} disabled /></Field>
      </div>
      <label className="pg-check">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        <span>{t('settings.notify')}</span>
      </label>
      <button className="pg-btn pg-btn-primary" type="submit">{t('common.save')}</button>
    </form>
  );
}

function PasswordForm({ t, onDone }: { t: T; onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const toast = useToast();
  return (
    <form
      className="pg-form"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api.changePassword(current, next);
          setCurrent('');
          setNext('');
          onDone();
        } catch (err) {
          toast.push((err as ApiError)?.message || t('common.failed'), 'error');
        }
      }}
    >
      <div className="pg-form-2">
        <Field label={t('settings.current')}><input className="pg-input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></Field>
        <Field label={t('settings.next')}><input className="pg-input" type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} /></Field>
      </div>
      <button className="pg-btn" type="submit">{t('settings.change')}</button>
    </form>
  );
}
