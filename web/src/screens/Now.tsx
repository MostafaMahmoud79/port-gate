import { useEffect, useState } from 'react';
import { api, Lang, PublicQueue } from '../api';
import { bi, fmtTime } from '../i18n';
import { useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

// The page a dispatcher opens from a WhatsApp link: no sign-in, no install,
// only their own company's trucks and where each one stands in its lane.
export default function Now({ t, lang, token }: { t: T; lang: Lang; token: string }) {
  const [data, setData] = useState<PublicQueue | null>(null);
  const [error, setError] = useState(false);

  useMeta({ title: t('now.title') + ' — ' + t('app.name'), description: t('now.sub') });

  useEffect(() => {
    let alive = true;
    const load = () => {
      api.publicQueue(token)
        .then((r) => { if (alive) { setData(r); setError(false); } })
        .catch(() => { if (alive) setError(true); });
    };
    load();
    // A dispatcher leaves this open on a second screen; it keeps itself current.
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 30000);
    return () => { alive = false; window.clearInterval(id); };
  }, [token]);

  if (error && !data) {
    return (
      <main className="pg-public" id="main">
        <div className="pg-public-card">
          <h1 className="pg-page-title">{t('now.title')}</h1>
          <p className="pg-page-sub">{t('now.expired')}</p>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="pg-public" id="main">
        <div className="pg-empty">{t('common.loading')}</div>
      </main>
    );
  }

  return (
    <main className="pg-public" id="main">
      <header className="pg-public-head">
        <div>
          <div className="pg-public-brand">{t('app.name')}</div>
          <h1 className="pg-page-title">{t('now.title')}</h1>
          <p className="pg-page-sub">{bi(data.company, lang)} · {t('now.sub')}</p>
        </div>
        <div className="pg-kpi" style={{ minWidth: 120 }}>
          <div className="pg-kpi-label">{t('now.total')}</div>
          <div className="pg-kpi-value">{data.total}</div>
        </div>
      </header>

      {data.total === 0 && (
        <div className="pg-card">
          <div className="pg-empty">{t('now.empty')}</div>
        </div>
      )}

      <div className="pg-gates">
        {data.gates.filter((g) => g.waiting > 0).map((g) => (
          <section className="pg-card" key={g.gate} style={{ margin: 0 }}>
            <div className="pg-card-head">
              <h2 className="pg-card-title">{t('common.gate')} {g.gate}</h2>
              <span className="pg-count">{t('queue.waiting', { n: g.waiting })}</span>
            </div>
            <div className="pg-card-body" style={{ paddingTop: 10 }}>
              <ol className="pg-now-list">
                {g.trucks.map((truck) => (
                  <li className={'pg-now-row' + (truck.position === 1 ? ' pg-now-first' : '')} key={truck.ref}>
                    <span className="pg-now-pos">{truck.position}</span>
                    <span className="pg-now-main">
                      <span className="pg-mono pg-strong">{truck.plate}</span>
                      <span className="pg-cell-sub">{truck.ref} · {t('now.slot')} {fmtTime(truck.windowTo, lang)}</span>
                    </span>
                    <span className={'pg-now-wait' + (truck.late ? ' pg-now-late' : '')}>
                      {truck.position === 1 ? t('now.next') : t('now.minutes', { n: truck.waitMin })}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        ))}
      </div>

      <p className="pg-public-foot">{t('now.foot', { time: fmtTime(data.generatedAt, lang) })}</p>
    </main>
  );
}
