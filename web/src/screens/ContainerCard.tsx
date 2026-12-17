import { useEffect, useState } from 'react';
import { api, type Lang, type PublicCard } from '../api';
import { ErrorState, Skeleton, useMeta } from '../components/ui';
import { StatusChip } from '../components/bits';
import { fmtDate, fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

/** The page a container's QR opens: no account, just the box's state. */
export default function ContainerCard({ t, lang, token }: { t: T; lang: Lang; token: string }) {
  const [card, setCard] = useState<PublicCard | null>(null);
  const [error, setError] = useState(false);

  useMeta({ title: t('card.title') + ' — ' + t('app.name'), description: t('card.sub') });

  useEffect(() => {
    let alive = true;
    api.publicCard(token)
      .then((r) => { if (alive) setCard(r.card); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [token]);

  return (
    <main className="pg-public" id="main">
      <div className="pg-public-bar">
        <div className="pg-brand">
          <img className="pg-mark" src="/icon.svg" alt="" width={32} height={32} />
          <div className="pg-brand-text">
            <span className="pg-brand-name">{t('app.name')}</span>
            <span className="pg-brand-sub">{t('app.sub')}</span>
          </div>
        </div>
      </div>

      {error && <div className="pg-card"><ErrorState message={t('card.invalid')} /></div>}
      {!error && !card && <div className="pg-card"><div className="pg-card-body"><Skeleton rows={3} /></div></div>}

      {card && (
        <div className="pg-card">
          <div className="pg-card-head">
            <div>
              <h1 className="pg-card-title pg-mono">{card.number}</h1>
              <p className="pg-cell-sub">{card.size}ft · {card.isoType} · {card.line[lang]}</p>
            </div>
            <StatusChip status={card.status} t={t} />
          </div>
          <div className="pg-card-body">
            <dl className="pg-facts">
              <div className="pg-fact"><dt className="pg-fact-label">{t('containers.customer')}</dt><dd className="pg-fact-value">{card.customer[lang]}</dd></div>
              <div className="pg-fact"><dt className="pg-fact-label">{t('card.vessel')}</dt><dd className="pg-fact-value">{card.vessel ? card.vessel.name : '—'}</dd></div>
              <div className="pg-fact">
                <dt className="pg-fact-label">{t('containers.position')}</dt>
                <dd className="pg-fact-value pg-mono">{card.position ? card.position.block + '-' + card.position.row + '-' + card.position.tier : '—'}</dd>
              </div>
              <div className="pg-fact"><dt className="pg-fact-label">{t('box.discharged')}</dt><dd className="pg-fact-value">{fmtDate(card.dischargedAt, lang)}</dd></div>
              <div className="pg-fact"><dt className="pg-fact-label">{t('card.days')}</dt><dd className="pg-fact-value pg-num">{card.days}</dd></div>
              <div className="pg-fact"><dt className="pg-fact-label">{t('card.freeLeft')}</dt><dd className="pg-fact-value pg-num">{card.daysLeft}</dd></div>
              <div className="pg-fact"><dt className="pg-fact-label">{t('card.due')}</dt><dd className="pg-fact-value pg-num pg-strong">{fmtMoney(card.amount, card.currency)}</dd></div>
            </dl>
            {card.condition === 'damaged' && <p className="pg-callout pg-callout-danger">{t('box.damaged')}</p>}
          </div>
        </div>
      )}
    </main>
  );
}
