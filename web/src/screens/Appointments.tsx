import { useEffect, useState } from 'react';
import { api, ApiError, Appointment, Lang } from '../api';
import { bi, fmtTime } from '../i18n';
import { EmptyState, ErrorState, Skeleton, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Appointments({ t, lang, tick, bump }: { t: T; lang: Lang; tick: number; bump: () => void }) {
  const [rows, setRows] = useState<Appointment[]>([]);
  const [refused, setRefused] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const toast = useToast();
  const [picking, setPicking] = useState<Appointment | null>(null);
  const slots = (() => {
    const out: { iso: string; label: string }[] = [];
    const base = new Date();
    base.setMinutes(0, 0, 0);
    for (let i = 1; i <= 8; i++) {
      const d = new Date(base.getTime() + i * 30 * 60000);
      out.push({ iso: d.toISOString(), label: fmtTime(d.toISOString()) });
    }
    return out;
  })();
  const [slot, setSlot] = useState('');

  useMeta({ title: t('appt.title') + ' — ' + t('app.name'), description: t('appt.sub') });

  const load = () => {
    setLoading(true);
    setLoadError(false);
    api.appointments()
      .then((r) => setRows(r.appointments))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  };
  useEffect(load, [tick]);

  const reserve = async (a: Appointment, iso?: string) => {
    setBusy(a.id); setRefused(null); setOk(null);
    const from = iso ? new Date(iso) : new Date(Date.now() + 60 * 60000);
    from.setMinutes(0, 0, 0);
    try {
      await api.reserveWindow(a.id, from.toISOString());
      setPicking(null);
      setOk(a.ref);
      toast.push(t('toast.slotReserved'));
      load();
      bump();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'cargo_not_released') setRefused(a.ref);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('appt.title')}</h1>
          <p className="pg-page-sub">{t('appt.sub')}</p>
        </div>
      </div>

      {refused && (
        <div className="pg-callout pg-callout-danger" style={{ marginBottom: 14 }}>
          <b>{t('appt.refused')} — {refused}. </b>{t('appt.refusedBody')}
        </div>
      )}
      {ok && <div className="pg-callout" style={{ marginBottom: 14 }}>{t('appt.reserved')} — {ok}</div>}

      <div className="pg-card">
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th>{t('col.ref')}</th>
                <th>{t('col.plate')}</th>
                <th>{t('col.company')}</th>
                <th>{t('appt.window')}</th>
                <th>{t('appt.released')}</th>
                <th>{t('col.status')}</th>
                <th>{t('col.action')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td className="pg-mono pg-strong">{a.ref}</td>
                  <td className="pg-mono">{a.plate}</td>
                  <td>{bi(a.company, lang)}</td>
                  <td className="pg-num" dir="ltr">{fmtTime(a.appointmentWindow.from)} – {fmtTime(a.appointmentWindow.to)}</td>
                  <td>
                    <span className={'pg-chip ' + (a.cargoReleased ? 'pg-chip-permitted' : 'pg-chip-rejected')}>
                      {a.cargoReleased ? t('appt.released') : t('appt.notReleased')}
                    </span>
                  </td>
                  <td><span className={'pg-chip pg-chip-' + a.status}>{t('status.' + a.status)}</span></td>
                  <td>
                    <button
                      className="pg-btn pg-btn-sm"
                      disabled={busy === a.id}
                      onClick={() => { setPicking(a); setSlot(slots[0]?.iso || ''); }}
                    >
                      {t('appt.reserve')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loading && rows.length === 0 && <div className="pg-card-body"><Skeleton rows={4} title={false} /></div>}
        {!loading && loadError && (
          <div className="pg-card-body">
            <ErrorState message={t('common.error')} onRetry={load} retryLabel={t('common.retry')} />
          </div>
        )}
        {!loading && !loadError && rows.length === 0 && (
          <div className="pg-card-body"><EmptyState title={t('bookings.emptyAll')} /></div>
        )}
      </div>

      <Dialog
        open={!!picking}
        onClose={() => setPicking(null)}
        title={t('appt.pickSlot')}
        description={picking ? picking.ref + ' · ' + picking.plate + ' · ' + bi(picking.company, lang) : undefined}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="pg-btn" onClick={() => setPicking(null)}>{t('common.cancel')}</button>
            <button
              type="button"
              className="pg-btn pg-btn-primary"
              disabled={!slot || !picking || busy === picking.id}
              onClick={() => picking && reserve(picking, slot)}
            >
              {t('appt.confirmSlot')}
            </button>
          </>
        }
      >
        <div className="pg-field">
          <label className="pg-label" htmlFor="slot">{t('appt.slot')}</label>
          <select id="slot" className="pg-input" value={slot} onChange={(e) => setSlot(e.target.value)} data-autofocus>
            {slots.map((s) => <option key={s.iso} value={s.iso}>{s.label}</option>)}
          </select>
          <span className="pg-hint">{t('appt.slotHint')}</span>
        </div>
        {picking && !picking.cargoReleased && (
          <div className="pg-callout pg-callout-danger" style={{ marginTop: 10 }}>{t('appt.refusedBody')}</div>
        )}
      </Dialog>
    </>
  );
}
