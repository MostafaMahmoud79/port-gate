import { useEffect, useState } from 'react';
import { api, ApiError, Lang, Statement as Stmt, StatementTrip } from '../api';
import { bi, fmtNum, fmtTime } from '../i18n';
import { useMeta } from '../components/ui';
import Dialog from '../components/Dialog';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Statement({ t, lang, setLang, refId }: { t: T; lang: Lang; setLang: (l: Lang) => void; refId: string }) {
  const [data, setData] = useState<{ trip: StatementTrip; statement: Stmt } | null>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);

  useMeta({ title: t('stmt.title') + ' — ' + t('app.name'), description: t('stmt.sub') });

  useEffect(() => {
    // A booking reference needs a session; a signed token from a shared link
    // does not, which is how the statement reaches the haulier at all.
    const call = /^BK-\d{4,6}$/i.test(refId) ? api.statement(refId) : api.publicStatement(refId);
    call
      .then(setData)
      .catch((e) => {
        const code = e instanceof ApiError ? e.code : undefined;
        setError(code === 'no_permit_yet' ? t('waiting.underGrace')
          : code === 'invalid_or_expired_link' ? t('stmt.expired')
          : code === 'unauthorized' ? t('stmt.signIn')
          : t('common.error'));
      });
  }, [refId, t]);

  return (
    <div className="pg-public pg-statement">
      <div className="pg-public-bar pg-statement-bar pg-noprint">
        <div className="pg-brand">
          <div className="pg-mark" aria-hidden="true">PG</div>
          <div className="pg-brand-text">
            <span className="pg-brand-name">{t('stmt.title')}</span>
            <span className="pg-brand-sub">{t('stmt.sub')}</span>
          </div>
        </div>
        <div className="pg-statement-actions">
          <div className="pg-lang">
            <button aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
            <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
          </div>
          <button className="pg-btn pg-btn-primary pg-btn-sm" disabled={!data} onClick={() => setPreview(true)}>{t('stmt.preview')}</button>
        </div>
      </div>

      {error && <div className="pg-card"><div className="pg-empty">{error}</div></div>}
      {!data && !error && <div className="pg-empty">{t('common.loading')}</div>}

      {data && (
        <div className="pg-stmt">
          <div className="pg-stmt-head">
            <div>
              <div className="pg-stmt-title">{t('stmt.title')}</div>
              <div className="pg-stmt-ref">{data.trip.ref} · {bi(data.trip.company, lang)}</div>
            </div>
            <div className="pg-mark" aria-hidden="true">PG</div>
          </div>

          <table className="pg-stmt-table">
            <tbody>
              <tr><th scope="row">{t('col.plate')}</th><td className="pg-mono">{data.trip.plate}</td></tr>
              <tr><th scope="row">{t('col.container')}</th><td className="pg-mono" dir="ltr">{data.trip.container}</td></tr>
              <tr><th scope="row">{t('pass.gate')}</th><td className="pg-mono">{data.trip.gate}</td></tr>
              <tr><th scope="row">{t('stmt.arrival')}</th><td className="pg-mono">{fmtTime(data.statement.arrivalAt)}</td></tr>
              <tr><th scope="row">{t('stmt.permit')}</th><td className="pg-mono">{fmtTime(data.statement.permitAt)}</td></tr>
              <tr><th scope="row">{t('stmt.permitNo')}</th><td className="pg-mono" dir="ltr">{data.statement.permitNo}</td></tr>
              <tr><th scope="row">{t('stmt.waiting')}</th><td>{t('waiting.minutes', { n: data.statement.minutes })}</td></tr>
              <tr><th scope="row">{t('stmt.grace')}</th><td>{data.statement.graceMinutes} {t('dash.min')}</td></tr>
              <tr><th scope="row">{t('stmt.billable')}</th><td>{data.statement.billableMinutes} {t('dash.min')}</td></tr>
              <tr><th scope="row">{t('stmt.rate')}</th><td>{fmtNum(data.statement.rate)} {t('waiting.currency')} / {t('dash.min').replace(t('dash.min'), lang === 'ar' ? 'ساعة' : 'hour')}</td></tr>
              <tr className="pg-stmt-total"><th scope="row">{t('stmt.amount')}</th><td>{fmtNum(data.statement.amount)} {t('waiting.currency')}</td></tr>
            </tbody>
          </table>

          <div className="pg-stmt-foot">
            <span>{t('stmt.footer')}</span>
            <span>{t('stmt.issued', { time: fmtTime(data.statement.issuedAt) })}</span>
          </div>
        </div>
      )}

      <Dialog
        open={preview && !!data}
        onClose={() => setPreview(false)}
        title={t('stmt.previewTitle')}
        description={t('stmt.previewHint')}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="pg-btn" onClick={() => setPreview(false)}>{t('common.close')}</button>
            <button type="button" className="pg-btn pg-btn-primary" data-autofocus onClick={() => window.print()}>
              {t('stmt.print')}
            </button>
          </>
        }
      >
        {data && (
          <table className="pg-stmt-table">
            <tbody>
              <tr><th scope="row">{t('col.ref')}</th><td className="pg-mono">{data.trip.ref}</td></tr>
              <tr><th scope="row">{t('col.plate')}</th><td className="pg-mono">{data.trip.plate}</td></tr>
              <tr><th scope="row">{t('stmt.waiting')}</th><td>{t('waiting.minutes', { n: data.statement.minutes })}</td></tr>
              <tr><th scope="row">{t('stmt.billable')}</th><td>{data.statement.billableMinutes} {t('dash.min')}</td></tr>
              <tr className="pg-stmt-total"><th scope="row">{t('stmt.amount')}</th><td>{fmtNum(data.statement.amount)} {t('waiting.currency')}</td></tr>
            </tbody>
          </table>
        )}
      </Dialog>
    </div>
  );
}
