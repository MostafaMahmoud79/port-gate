import { useEffect, useState } from 'react';
import { api, Lang, Trip } from '../api';
import { bi, fmtTime } from '../i18n';
import { useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Pass({ t, lang, setLang, token }: { t: T; lang: Lang; setLang: (l: Lang) => void; token: string }) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [failed, setFailed] = useState(false);
  const [days, setDays] = useState<number | null>(null);

  useMeta({ title: t('pass.title') + ' — ' + t('app.name'), description: t('pass.sub') });

  useEffect(() => {
    api.publicTrip(token)
      .then((r) => { setTrip(r.trip); setDays(r.expiresInDays); })
      .catch(() => setFailed(true));
  }, [token]);

  return (
    <div className="pg-public">
      <div className="pg-public-bar">
        <div className="pg-brand">
          <div className="pg-mark" aria-hidden>PG</div>
          <div className="pg-brand-text">
            <span className="pg-brand-name">{t('app.name')}</span>
            <span className="pg-brand-sub">{t('pass.sub')}</span>
          </div>
        </div>
        <div className="pg-lang" role="group" aria-label={t('lang.label')}>
          <button aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
          <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
        </div>
      </div>

      {failed && (
        <div className="pg-card">
          <div className="pg-state" role="alert">
            <div className="pg-state-icon" aria-hidden>!</div>
            <h1 className="pg-state-title">{t('status.expired')}</h1>
            <p className="pg-state-hint">{t('status.private')}</p>
          </div>
        </div>
      )}
      {!trip && !failed && <div className="pg-card"><div className="pg-card-body"><div className="pg-skel pg-skel-title" /><div className="pg-skel pg-skel-row" /></div></div>}

      {trip && (
        <div className="pg-pass">
          <div className="pg-pass-head">
            <span className="pg-pass-label">{t('pass.title')}</span>
            <span className="pg-booking-ref">{trip.ref}</span>
          </div>
          <div className="pg-pass-plate" dir="rtl">{trip.plate}</div>
          <div className="pg-pass-grid">
            <div>
              <span className="pg-fact-label">{t('pass.container')}</span>
              <div className="pg-fact-value pg-mono" dir="ltr">{trip.container}</div>
            </div>
            <div>
              <span className="pg-fact-label">{t('pass.gate')}</span>
              <div className="pg-fact-value pg-mono">{trip.gate}{trip.dock ? ' · ' + trip.dock : ''}</div>
            </div>
            <div>
              <span className="pg-fact-label">{t('pass.window')}</span>
              <div className="pg-fact-value pg-num" dir="ltr">
                {fmtTime(trip.appointmentWindow.from)} – {fmtTime(trip.appointmentWindow.to)}
              </div>
            </div>
            <div>
              <span className="pg-fact-label">{t('pass.status')}</span>
              <div className="pg-fact-value"><span className={'pg-chip pg-chip-' + trip.status}>{t('status.' + trip.status)}</span></div>
            </div>
          </div>
          <div className="pg-pass-qr">
            <img src={'/api/public/trip/' + encodeURIComponent(token) + '/qr.svg'} alt={t('pass.qrHint')} width={220} height={220} />
            <div className="pg-hint">{t('pass.qrHint')}</div>
            {days != null && <div className="pg-hint">{t('pass.validFor', { n: days })}</div>}
          </div>
          <div className="pg-pass-foot">{bi(trip.company, lang)} · {bi(trip.driver, lang)}</div>
          <div className="pg-hint" style={{ textAlign: 'center', marginTop: 10 }}>{t('status.private')}</div>
        </div>
      )}
    </div>
  );
}
