import { useEffect, useState } from 'react';
import { api, Lang, Trip } from '../api';
import { bi, fmtNum, fmtTime } from '../i18n';
import { useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Status({ t, lang, setLang, token }: { t: T; lang: Lang; setLang: (l: Lang) => void; token: string }) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [failed, setFailed] = useState(false);

  useMeta({ title: t('status.title') + ' — ' + t('app.name'), description: t('status.sub') });

  useEffect(() => {
    api.publicTrip(token).then((r) => setTrip(r.trip)).catch(() => setFailed(true));
  }, [token]);

  return (
    <div className="pg-public">
      <div className="pg-public-bar">
        <div className="pg-brand">
          <div className="pg-mark" aria-hidden>PG</div>
          <div className="pg-brand-text">
            <span className="pg-brand-name">{t('status.title')}</span>
            <span className="pg-brand-sub">{t('status.sub')}</span>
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
        <div className="pg-card">
          <div className="pg-booking-banner">
            <span className="pg-booking-ref">{trip.ref}</span>
            <span className={'pg-chip pg-chip-' + trip.status}>{t('status.' + trip.status)}</span>
            <span className="pg-booking-meta">
              <span>{bi(trip.company, lang)}</span>
              <span className="pg-mono">{trip.plate}</span>
              <span className="pg-mono" dir="ltr">{trip.container}</span>
            </span>
          </div>
          <div className="pg-card-body">
            <div className="pg-facts">
              <div className="pg-fact">
                <div className="pg-fact-label">{t('status.window')}</div>
                <div className="pg-fact-value pg-num" dir="ltr">
                  {fmtTime(trip.appointmentWindow.from)} – {fmtTime(trip.appointmentWindow.to)}
                </div>
              </div>
              <div className="pg-fact">
                <div className="pg-fact-label">{t('pass.gate')}</div>
                <div className="pg-fact-value pg-mono">{trip.gate}</div>
              </div>
              <div className="pg-fact">
                <div className="pg-fact-label">{t('status.waiting')}</div>
                <div className="pg-fact-value">{t('waiting.minutes', { n: trip.waiting.minutes })}</div>
              </div>
              <div className="pg-fact">
                <div className="pg-fact-label">{t('status.amount')}</div>
                <div className="pg-fact-value">
                  {trip.waiting.amount > 0 ? fmtNum(trip.waiting.amount) + ' ' + t('waiting.currency') : '—'}
                </div>
              </div>
            </div>

            {trip.reason && (
              <div className="pg-callout" style={{ marginTop: 14 }}>
                <b>{t('status.reason')}: </b>{t('reason.' + trip.reason)}
              </div>
            )}

            <h2 className="pg-card-title" style={{ margin: '20px 0 10px' }}>{t('status.timeline')}</h2>
            <ol className="pg-timeline">
              {trip.timeline.map((e, i) => (
                <li key={i} className={'pg-timeline-item pg-timeline-' + e.key}>
                  <span className="pg-timeline-dot" aria-hidden />
                  <div>
                    <div className="pg-timeline-title">{t('status.step.' + e.key)}</div>
                    <div className="pg-timeline-meta">
                      <span className="pg-mono">{fmtTime(e.at)}</span>
                      {e.reason && <span> · {t('reason.' + e.reason)}</span>}
                      {e.permitNo && <span className="pg-mono"> · {e.permitNo}</span>}
                      {e.note && <span> · {e.note}</span>}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <p className="pg-hint" style={{ marginTop: 14 }}>{t('status.private')}</p>
          </div>
        </div>
      )}
    </div>
  );
}
